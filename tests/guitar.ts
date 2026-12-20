import type { renderPluck } from '../src/audio/synth/pluck.ts';
import type { renderVoice } from './voice.ts';

declare global {
  interface Window {
    /** Synthèse de corde de l'application, injectée avant la guitare virtuelle. */
    pluckString: typeof renderPluck;
    speech: typeof renderVoice;
    guitar: {
      play: (midi: number, o?: { delay?: number; cents?: number; duration?: number }) => void;
      sequence: (notes: Array<{ midi: number; at: number }>) => void;
      /** Voix de synthèse près du micro (tests/voice.ts). */
      speak: (seconds: number, f0?: number) => void;
      endTrack: () => void;
      /** Horloge du contexte audio de la guitare, en secondes. */
      clock: () => number;
      opened: number;
    };
  }
}

/**
 * Guitare virtuelle branchée à la place du micro physique : `getUserMedia` renvoie un flux audio réel,
 * alimenté par des cordes synthétiques (injecter d'abord `pluckString` et `speech`). Tout ce qui suit (AudioWorklet, Worker, détection, exercices)
 * est le code de production, sans aucune modification. Seule la capsule du micro n'est pas testée.
 */
export function virtualGuitar({ loopbackMs, deny }: { loopbackMs: number; deny: boolean }): void {
  if (typeof AudioContext === 'undefined' || !navigator.mediaDevices) return;
  let ctx: AudioContext | null = null, bus: MediaStreamAudioDestinationNode | null = null, stream: MediaStream | null = null;
  const Native = window.AudioContext;
  let speaker: AudioNode | null = null, tapped: MediaStreamAudioDestinationNode | null = null;
  if (loopbackMs) {
    // Air entre haut-parleur et micro : tout ce que l'application émet revient au micro, retardé et atténué.
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => unknown;
    AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
      if (a[0] === this.context.destination && speaker?.context !== this.context) {
        const d = this.context.createDelay(1), g = this.context.createGain();
        d.delayTime.value = loopbackMs / 1000;
        g.gain.value = 0.25;
        tapped = (this.context as AudioContext).createMediaStreamDestination();
        connect.call(d, g);
        connect.call(g, tapped);
        speaker = d;
      }
      if (a[0] === this.context.destination && speaker) connect.call(this, speaker);
      return connect.apply(this, a);
    } as typeof AudioNode.prototype.connect;
  }
  const open = (): void => {
    if (ctx) return;
    // Grand tampon : une microcoupure du flux simulé ressemble à une nouvelle attaque, ce qu'un vrai micro ne produit pas.
    ctx = new Native({ latencyHint: loopbackMs ? 'interactive' : 'playback' });
    bus = ctx.createMediaStreamDestination();
    const quiet = ctx.createBufferSource(), b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() - 0.5) * 0.0004; // souffle de pièce
    quiet.buffer = b;
    quiet.loop = true;
    quiet.connect(bus);
    quiet.start();
    void ctx.resume();
  };
  const note = (midi: number, at: number, cents = 0, duration = 0.9): void => {
    // Même corde modélisée que celle de l'application (Karplus-Strong), étouffée à la fin de la durée demandée.
    const c = ctx!, samples = window.pluckString({ freq: 440 * 2 ** ((midi - 69 + cents / 100) / 12), sampleRate: c.sampleRate, duration: duration + 0.1 });
    const b = c.createBuffer(1, samples.length, c.sampleRate), src = c.createBufferSource(), env = c.createGain();
    b.copyToChannel(samples, 0);
    src.buffer = b;
    env.gain.setValueAtTime(0.3, at);
    env.gain.exponentialRampToValueAtTime(0.015, at + duration); // s'éteint sans être coupée net
    env.gain.linearRampToValueAtTime(0, at + duration + 0.04);
    src.connect(env).connect(bus!);
    src.start(at);
  };
  window.guitar = {
    opened: 0,
    clock: () => ctx?.currentTime ?? 0,
    play: (midi, p = {}) => note(midi, ctx!.currentTime + 0.02 + (p.delay ?? 0), p.cents, p.duration),
    sequence: (notes) => { const t = ctx!.currentTime; notes.forEach((n) => note(n.midi, t + n.at, 0, 0.35)); },
    speak: (seconds, f0 = 130) => {
      const c = ctx!, samples = window.speech({ seconds, sampleRate: c.sampleRate, f0, seed: 3 }), b = c.createBuffer(1, samples.length, c.sampleRate), src = c.createBufferSource();
      b.copyToChannel(samples, 0);
      src.buffer = b;
      src.connect(bus!);
      src.start();
    },
    endTrack: () => { const t = stream!.getAudioTracks()[0]!; t.stop(); t.dispatchEvent(new Event('ended')); },
  };
  // Sur le prototype : WebKit peut libérer l'objet `navigator.mediaDevices` et perdre une fonction posée dessus.
  MediaDevices.prototype.getUserMedia = async () => {
    if (deny) throw new DOMException('refus', 'NotAllowedError');
    window.guitar.opened++;
    if (tapped) return (stream = tapped.stream);
    open();
    stream = new MediaStream([bus!.stream.getAudioTracks()[0]!.clone()]);
    return stream;
  };
}

const CLASSES: Record<string, number> = { Do: 0, 'Do♯': 1, Ré: 2, 'Ré♯': 3, Mi: 4, Fa: 5, 'Fa♯': 6, Sol: 7, 'Sol♯': 8, La: 9, 'La♯': 10, Si: 11 };
const OPEN: Record<string, number> = { '1re': 64, '2e': 59, '3e': 55, '4e': 50, '5e': 45, '6e': 40 };
/** Note demandée à l'écran -> numéro MIDI, pour les cases 0 à 8 de la corde annoncée. */
export function promptToMidi(name: string, where: string): number {
  const open = OPEN[/^(1re|[2-6]e)/.exec(where)![1]!]!, pc = CLASSES[name]!;
  for (let f = 0; f < 12; f++) if ((open + f) % 12 === pc) return open + f;
  throw new Error(`${name} ${where}`);
}
