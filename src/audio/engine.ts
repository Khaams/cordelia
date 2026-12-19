import type { AnalysisMode } from './dsp/pipeline.ts';
import type { NoteEvent, OnsetEvent, PitchFrame } from './dsp/types.ts';
import { midiToFreq } from './dsp/pitch.ts';
import { renderPluck } from './synth/pluck.ts';
import { SmoothClock } from './clock.ts';
import type { Ambience, WorkerInput, WorkerOutput } from './analysis.worker.ts';
import type { Sensitivity } from './dsp/validator.ts';

/**
 * - `interrupted` : iPadOS a coupé l'audio (appel, Siri, veille, autre app). Un toucher relance tout.
 * - `denied` : micro refusé. - `unavailable` : pas de micro ou page non HTTPS.
 */
/** Trames d'analyse reçues avant d'annoncer le micro prêt (~90 ms) : le détecteur d'attaque et le plancher de bruit sont alors calés. */
const READY_FRAMES = 8;

export type MicStatus = 'off' | 'starting' | 'on' | 'interrupted' | 'denied' | 'unavailable' | 'error';
export interface EngineState { mic: MicStatus; detail: string; silentInput: boolean }

interface AudioSessionLike { type: string }
type Nav = Navigator & { audioSession?: AudioSessionLike };

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T | 'timeout'> => Promise.race([p, wait(ms).then(() => 'timeout' as const)]);

export class AudioEngine {
  state: EngineState = { mic: 'off', detail: '', silentInput: false };
  /** Dernière trame d'analyse, lue par les animations sans passer par React. */
  latest: { frame: PitchFrame | null; peak: number; cpuMs: number; receivedAt: number; ambience: Ambience } = { frame: null, peak: 0, cpuMs: 0, receivedAt: 0, ambience: { voice: 0, other: 0 } };
  /** Journal technique affiché dans le diagnostic. */
  readonly log: string[] = [];

  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private stream: MediaStream | null = null;
  private nodes: AudioNode[] = [];
  private worker: Worker | null = null;
  private mode: AnalysisMode = 'play';
  private sensitivity: Sensitivity = 'equilibre';
  private wanted = false;
  private generation = 0;
  private lastFrameAt = 0;
  private lastSignalAt = 0;
  private relay = false;
  private framesSeen = 0;
  private onFlow: (() => void) | null = null;
  private recoveries = 0;
  private watchdog: ReturnType<typeof setInterval> | undefined;
  private muteTimer: ReturnType<typeof setTimeout> | undefined;
  private deafUntil = -Infinity;
  private readonly clock = new SmoothClock();
  private readonly plucks = new Map<string, AudioBuffer>();
  private readonly voices = new Set<AudioScheduledSourceNode>();
  private readonly stateListeners = new Set<() => void>();
  private readonly noteListeners = new Set<(e: NoteEvent) => void>();
  private readonly onsetListeners = new Set<(e: OnsetEvent) => void>();
  private readonly frameListeners = new Set<(f: PitchFrame) => void>();

  constructor() {
    document.addEventListener('visibilitychange', () => void this.onVisibility());
    window.addEventListener('pagehide', () => this.release());
    navigator.mediaDevices?.addEventListener?.('devicechange', () => this.note('périphériques audio modifiés'));
  }

  /* ---------- Abonnements ---------- */
  subscribe = (f: () => void): (() => void) => { this.stateListeners.add(f); return () => this.stateListeners.delete(f); };
  getState = (): EngineState => this.state;
  /** Notes de guitare sûres. `doubtful` y ajoute les notes mises en doute dans le calme : utile pour créer, où rien n'est jugé. */
  onNote(f: (e: NoteEvent) => void, doubtful = false): () => void {
    return this.onObservation((e) => { const v = e.observation?.validity ?? 'valid'; if (v === 'valid' || (doubtful && v === 'uncertain')) f(e); });
  }
  /** Toutes les notes entendues, avec leur validité : pour les juges, qui décident quoi faire du doute. */
  onObservation(f: (e: NoteEvent) => void): () => void { this.noteListeners.add(f); return () => this.noteListeners.delete(f); }
  onOnset(f: (e: OnsetEvent) => void): () => void { this.onsetListeners.add(f); return () => this.onsetListeners.delete(f); }
  onFrame(f: (f: PitchFrame) => void): () => void { this.frameListeners.add(f); return () => this.frameListeners.delete(f); }

  private set(patch: Partial<EngineState>): void {
    const next = { ...this.state, ...patch };
    if (next.mic === this.state.mic && next.detail === this.state.detail && next.silentInput === this.state.silentInput) return;
    if (next.mic !== this.state.mic) this.note(`micro : ${next.mic}${next.detail ? ` (${next.detail})` : ''}`);
    this.state = next;
    this.stateListeners.forEach((f) => f());
  }
  private note(line: string): void {
    this.log.push(`${new Date().toLocaleTimeString('fr')} ${line}`);
    if (this.log.length > 60) this.log.shift();
  }

  /* ---------- Contexte et sortie ---------- */
  get context(): AudioContext | null { return this.ctx; }
  get now(): number { return this.ctx?.currentTime ?? 0; }
  get outputLatency(): number {
    const c = this.ctx as (AudioContext & { outputLatency?: number }) | null;
    return c ? c.outputLatency || c.baseLatency || 0 : 0;
  }
  /** Temps audio de ce que l'on entend maintenant, lissé pour l'affichage. */
  audibleTime(): number {
    return this.ctx ? this.clock.read(this.ctx.currentTime, performance.now()) - this.outputLatency : 0;
  }

  private session(type: 'playback' | 'play-and-record'): void {
    // Safari : sans cela, l'interrupteur silencieux coupe Web Audio.
    const s = (navigator as Nav).audioSession;
    if (s) try { s.type = type; } catch { this.note(`audioSession ${type} refusée`); }
  }

  /** À appeler dans un geste de l'utilisateur. Crée ou relance le contexte. */
  async unlock(): Promise<AudioContext> {
    if (!this.wanted) this.session('playback');
    let ctx = this.ctx;
    if (!ctx || ctx.state === 'closed') ctx = this.createContext();
    if (ctx.state !== 'running') {
      await withTimeout(ctx.resume().catch(() => undefined), 800);
      if ((ctx.state as string) !== 'running') {
        // WebKit peut rester bloqué en « interrupted » : seul un contexte neuf repart.
        this.note(`contexte bloqué (${ctx.state}), recréation`);
        this.dropContext();
        ctx = this.createContext();
        await withTimeout(ctx.resume().catch(() => undefined), 800);
      }
    }
    return ctx;
  }

  private createContext(): AudioContext {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    const out = ctx.createGain();
    out.gain.value = 0.9;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    out.connect(limiter).connect(ctx.destination);
    ctx.onstatechange = () => {
      if (ctx !== this.ctx) return;
      this.note(`contexte : ${ctx.state}`);
      if (ctx.state !== 'running' && this.wanted && this.state.mic === 'on' && document.visibilityState === 'visible') this.set({ mic: 'interrupted', detail: 'audio suspendu par iPadOS' });
      else if (ctx.state === 'running' && this.state.mic === 'interrupted' && this.streamAlive()) this.set({ mic: 'on', detail: '' });
    };
    this.ctx = ctx;
    this.out = out;
    this.clock.reset();
    this.plucks.clear();
    this.note(`contexte créé à ${ctx.sampleRate} Hz`);
    return ctx;
  }
  private dropContext(): void {
    const old = this.ctx;
    this.ctx = null;
    this.out = null;
    this.voices.clear();
    void old?.close().catch(() => undefined);
  }

  /* ---------- Micro ---------- */
  private streamAlive(): boolean { return !!this.stream?.getAudioTracks().some((t) => t.readyState === 'live'); }

  setMode(mode: AnalysisMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.post({ type: 'mode', mode });
  }

  setSensitivity(sensitivity: Sensitivity): void {
    if (sensitivity === this.sensitivity) return;
    this.sensitivity = sensitivity;
    this.post({ type: 'sensitivity', sensitivity });
  }
  /** Présence récente d'un son étranger à la guitare (0 à 1). */
  get foreign(): number { return Math.max(this.latest.ambience.voice, this.latest.ambience.other); }

  /** À appeler dans un geste de l'utilisateur. */
  async startMic(): Promise<boolean> {
    this.wanted = true;
    if (this.state.mic === 'on' && this.streamAlive() && this.ctx?.state === 'running') return true;
    const generation = ++this.generation;
    this.teardownMic();
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      this.set({ mic: 'unavailable', detail: window.isSecureContext ? 'aucun micro accessible' : 'une adresse HTTPS est nécessaire' });
      return false;
    }
    this.set({ mic: 'starting', detail: '', silentInput: false });
    this.session('play-and-record');
    const unlocking = this.unlock(); // avant tout await : le geste est encore valable
    let stream: MediaStream;
    try {
      // Les traitements « voix » déforment la guitare : annulation d'écho et réduction de bruit coupent les notes tenues.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 1 } },
      });
    } catch (e) {
      if (generation !== this.generation) return false;
      const name = e instanceof DOMException ? e.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') this.set({ mic: 'denied', detail: '' });
      else if (name === 'NotFoundError') this.set({ mic: 'unavailable', detail: 'aucun micro détecté' });
      else this.set({ mic: 'error', detail: name || String(e) });
      this.wanted = false;
      return false;
    }
    if (generation !== this.generation) {
      stream.getTracks().forEach((t) => t.stop());
      return false;
    }
    this.stream = stream;
    try {
      let ctx = await unlocking;
      // L'ouverture du micro peut changer la fréquence matérielle : un ancien contexte donnerait un son déformé.
      const rate = stream.getAudioTracks()[0]?.getSettings().sampleRate;
      if (rate && rate !== ctx.sampleRate) {
        this.note(`micro à ${rate} Hz, contexte à ${ctx.sampleRate} Hz : recréation`);
        this.dropContext();
        ctx = await this.unlock();
      }
      await this.connect(ctx, stream);
      if (generation !== this.generation) return false;
    } catch (e) {
      this.teardownMic();
      this.set({ mic: 'error', detail: e instanceof Error ? e.message : String(e) });
      return false;
    }
    // « Prêt » n'est annoncé qu'une fois l'analyse réellement alimentée : sinon la première note serait perdue.
    const flowing = ctx_running(this.ctx) && await this.listening(3000);
    if (generation !== this.generation) return false;
    if (!ctx_running(this.ctx)) { this.set({ mic: 'interrupted', detail: 'touche pour démarrer' }); return true; }
    if (!flowing) {
      if (this.relay) { this.set({ mic: 'interrupted', detail: 'le micro ne répond plus' }); return false; }
      this.relay = true; // le canal direct Worklet -> Worker n'a rien livré
      this.note('aucune trame à l’ouverture, passage en mode relais');
      return this.startMic();
    }
    this.lastSignalAt = performance.now();
    this.set({ mic: 'on', detail: '' });
    return true;
  }

  private listening(timeoutMs: number): Promise<boolean> {
    return new Promise((resolve) => {
      const done = (ok: boolean): void => { clearTimeout(timer); this.onFlow = null; resolve(ok); };
      const timer = setTimeout(() => done(false), timeoutMs);
      this.onFlow = () => { if (this.framesSeen >= READY_FRAMES) done(true); };
    });
  }

  private async connect(ctx: AudioContext, stream: MediaStream): Promise<void> {
    await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}capture-worklet.js`);
    const source = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, 'cordelia-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit' });
    const sink = ctx.createGain(); // relié à la sortie, muet : WebKit n'exécute pas un nœud isolé
    sink.gain.value = 0;
    source.connect(node).connect(sink).connect(ctx.destination);
    this.nodes = [source, node, sink];

    this.worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<WorkerOutput>) => this.receive(e.data);
    this.worker.onerror = (e) => this.set({ mic: 'error', detail: `analyse : ${e.message}` });
    if (this.relay) {
      node.port.onmessage = (e: MessageEvent<{ samples: Float32Array; time: number }>) => this.post({ type: 'audio', ...e.data }, [e.data.samples.buffer]);
      this.post({ type: 'init', sampleRate: ctx.sampleRate, mode: this.mode, sensitivity: this.sensitivity });
    } else {
      const channel = new MessageChannel();
      node.port.postMessage({ port: channel.port1 }, [channel.port1]);
      this.post({ type: 'init', sampleRate: ctx.sampleRate, mode: this.mode, sensitivity: this.sensitivity, port: channel.port2 }, [channel.port2]);
    }

    const track = stream.getAudioTracks()[0]!;
    track.onended = () => { if (this.stream === stream) this.set({ mic: 'interrupted', detail: 'micro repris par le système' }); };
    track.onmute = () => {
      clearTimeout(this.muteTimer);
      this.muteTimer = setTimeout(() => { if (this.stream === stream && track.muted) this.set({ mic: 'interrupted', detail: 'micro coupé par le système' }); }, 1200);
    };
    track.onunmute = () => {
      clearTimeout(this.muteTimer);
      if (this.stream === stream && this.state.mic === 'interrupted' && ctx_running(this.ctx)) this.set({ mic: 'on', detail: '' });
    };
    this.lastFrameAt = this.lastSignalAt = performance.now();
    this.watchdog = setInterval(() => void this.check(), 500);
  }

  /** Surveille l'arrivée des trames : le flux peut mourir sans aucun événement. */
  private async check(): Promise<void> {
    if (document.visibilityState !== 'visible' || this.state.mic !== 'on') return;
    const t = performance.now();
    if (t - this.lastFrameAt > 1800) {
      if (this.recoveries++ < 2) {
        if (!this.latest.frame) this.relay = true; // le canal direct Worklet -> Worker n'a jamais rien livré
        this.note(`aucune trame, relance ${this.recoveries}${this.relay ? ' en mode relais' : ''}`);
        this.set({ mic: 'starting', detail: 'relance du micro' });
        await this.startMic();
      } else this.set({ mic: 'interrupted', detail: 'le micro ne répond plus' });
      return;
    }
    this.set({ silentInput: t - this.lastSignalAt > 4000 });
  }

  private receive(m: WorkerOutput): void {
    if (m.type === 'frame') {
      this.lastFrameAt = performance.now();
      this.framesSeen++;
      this.onFlow?.();
      if (m.peak > 1e-5) { this.lastSignalAt = this.lastFrameAt; this.recoveries = 0; }
      this.latest = { frame: m.frame, peak: m.peak, cpuMs: m.cpuMs, receivedAt: this.lastFrameAt, ambience: m.ambience };
      this.frameListeners.forEach((f) => f(m.frame));
    } else if (m.event.type === 'note') {
      const e = m.event;
      if (e.onsetTime >= this.deafUntil) this.noteListeners.forEach((f) => f(e));
    } else if (m.event.type === 'onset') {
      const e = m.event;
      this.onsetListeners.forEach((f) => f(e));
    }
  }
  private post(m: WorkerInput, transfer: Transferable[] = []): void { this.worker?.postMessage(m, transfer); }

  private teardownMic(): void {
    clearInterval(this.watchdog);
    clearTimeout(this.muteTimer);
    this.stream?.getTracks().forEach((t) => { t.onended = t.onmute = t.onunmute = null; t.stop(); });
    this.stream = null;
    this.nodes.forEach((n) => n.disconnect());
    this.nodes = [];
    this.worker?.terminate();
    this.worker = null;
    this.latest = { frame: null, peak: 0, cpuMs: 0, receivedAt: 0, ambience: { voice: 0, other: 0 } };
    this.framesSeen = 0;
  }

  stopMic(): void {
    this.wanted = false;
    this.generation++;
    this.teardownMic();
    this.session('playback');
    this.set({ mic: 'off', detail: '', silentInput: false });
  }

  /** Relance complète après interruption, dans un geste de l'utilisateur. */
  async recover(): Promise<boolean> {
    this.recoveries = 0;
    this.note('reprise demandée');
    if (this.ctx && this.ctx.state !== 'running') this.dropContext();
    this.generation++;
    this.teardownMic();
    this.state = { ...this.state, mic: 'off' };
    return this.startMic();
  }

  private async onVisibility(): Promise<void> {
    if (document.visibilityState === 'hidden') {
      this.stopSounds();
      if (this.wanted && this.state.mic !== 'denied') {
        this.generation++;
        this.teardownMic(); // le voyant du micro s'éteint dès que l'application n'est plus visible
        this.set({ mic: 'interrupted', detail: 'application en arrière-plan' });
      }
      void this.ctx?.suspend().catch(() => undefined);
    } else if (this.wanted && this.state.mic === 'interrupted') {
      await wait(250); // iPadOS rend la session audio avec un léger délai
      this.recoveries = 0;
      await this.startMic();
    }
  }
  private release(): void {
    this.generation++;
    this.teardownMic();
    if (this.wanted) this.set({ mic: 'interrupted', detail: 'application en arrière-plan' });
  }

  /* ---------- Sons ---------- */
  /** Ignore les notes captées jusqu'à cet instant : l'application ne doit pas s'écouter elle-même. */
  deafen(until: number): void { this.deafUntil = Math.max(this.deafUntil, until); }
  listenNow(): void { this.deafUntil = -Infinity; }

  track(node: AudioScheduledSourceNode): void {
    this.voices.add(node);
    node.addEventListener('ended', () => this.voices.delete(node));
  }
  stopSounds(): void {
    for (const v of this.voices) try { v.stop(); } catch { /* pas encore démarrée */ }
    this.voices.clear();
  }
  get output(): GainNode | null { return this.out; }

  /** Joue une corde synthétique. @returns instant de fin (s). */
  pluck(midi: number, at = 0, o: { gain?: number; duration?: number; mute?: boolean } = {}): number {
    const { ctx, out } = this;
    if (!ctx || !out) return 0;
    const duration = o.duration ?? 1.6;
    const key = `${midi}:${duration}`;
    let buffer = this.plucks.get(key);
    if (!buffer) {
      const data = renderPluck({ freq: midiToFreq(midi), sampleRate: ctx.sampleRate, duration });
      buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buffer.copyToChannel(data, 0);
      this.plucks.set(key, buffer);
    }
    const when = Math.max(at, ctx.currentTime + 0.01);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = o.gain ?? 0.7;
    source.connect(gain).connect(out);
    source.start(when);
    this.track(source);
    if (o.mute !== false) this.deafen(when + duration + this.outputLatency + 0.12);
    return when + duration;
  }
}
const ctx_running = (c: AudioContext | null): boolean => c?.state === 'running';

export const engine = new AudioEngine();
