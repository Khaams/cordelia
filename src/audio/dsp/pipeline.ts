import { OnsetDetector } from './onset.ts';
import { freqToMidi, McLeodDetector } from './pitch.ts';
import { NoteTracker, type TrackerOptions } from './tracker.ts';
import type { AnalysisEvent, MonophonicDetector, ObservationValidator, PitchFrame, PolyphonicAnalyzer, PolyphonicFrame } from './types.ts';

export type AnalysisMode = 'play' | 'tuner';

export interface PipelineOptions {
  sampleRate: number;
  /** `play` : fenêtre courte, latence minimale. `tuner` : fenêtre double, précision maximale. */
  mode?: AnalysisMode;
  hop?: number;
  detector?: MonophonicDetector;
  tracker?: TrackerOptions;
  polyphonic?: PolyphonicAnalyzer;
  /** Décide ce que vaut chaque note entendue. Sans elle, tout son périodique passe pour de la guitare. */
  validator?: ObservationValidator;
  onFrame?: (frame: PitchFrame) => void;
  onEvent?: (event: AnalysisEvent) => void;
  onPolyphonic?: (frame: PolyphonicFrame) => void;
}

/** Filtre biquad passe-haut / passe-bas (formules RBJ, Q = 0,707). */
class Biquad {
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  private readonly b: [number, number, number];
  private readonly a: [number, number];
  constructor(type: 'hp' | 'lp', freq: number, sampleRate: number) {
    const w = (2 * Math.PI * freq) / sampleRate;
    const c = Math.cos(w), alpha = Math.sin(w) / Math.SQRT2, a0 = 1 + alpha;
    const k = type === 'hp' ? (1 + c) / 2 : (1 - c) / 2;
    this.b = [k / a0, ((type === 'hp' ? -2 : 2) * k) / a0, k / a0];
    this.a = [(-2 * c) / a0, (1 - alpha) / a0];
  }
  step(x: number): number {
    const y = this.b[0] * x + this.b[1] * this.x1 + this.b[2] * this.x2 - this.a[0] * this.y1 - this.a[1] * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
  reset(): void { this.x1 = this.x2 = this.y1 = this.y2 = 0; }
}

const toDb = (power: number): number => 10 * Math.log10(power + 1e-12);

/** Chaîne complète : filtrage, découpage en trames, hauteur, attaques, notes. Accepte des blocs de toute taille. */
export class AnalysisPipeline {
  readonly sampleRate: number;
  readonly hop: number;
  readonly windowSize: number;
  private readonly detector: MonophonicDetector;
  private readonly onsets: OnsetDetector;
  private readonly tracker: NoteTracker;
  private readonly o: PipelineOptions;
  private readonly hp: Biquad;
  private readonly lp: Biquad;
  private readonly buffer: Float32Array; // signal filtré, le plus récent à la fin
  private fill = 0;
  private floorDb = -60;
  private lastOnset = -1;
  private seen = 0;

  constructor(o: PipelineOptions) {
    this.o = o;
    this.sampleRate = o.sampleRate;
    const scale = o.sampleRate > 70000 ? 2 : 1;
    this.hop = o.hop ?? 512 * scale;
    this.windowSize = o.detector?.windowSize ?? (o.mode === 'tuner' ? 4096 : 2048) * scale;
    this.detector = o.detector ?? new McLeodDetector({ sampleRate: o.sampleRate, windowSize: this.windowSize });
    this.onsets = new OnsetDetector(o.sampleRate, this.hop);
    this.tracker = new NoteTracker(o.tracker);
    this.hp = new Biquad('hp', 60, o.sampleRate);
    this.lp = new Biquad('lp', 5000, o.sampleRate);
    this.buffer = new Float32Array(Math.max(this.windowSize, o.polyphonic?.windowSize ?? 0, this.onsets.windowSize, o.validator ? 4096 * scale : 0) + this.hop);
  }

  reset(): void {
    this.fill = 0;
    this.seen = 0;
    this.buffer.fill(0);
    this.hp.reset();
    this.lp.reset();
    this.onsets.reset();
    this.tracker.reset();
    this.floorDb = -60;
    this.lastOnset = -1;
    this.o.polyphonic?.reset();
    this.o.validator?.reset();
  }

  /** @param startTime instant du premier échantillon du bloc (s, horloge AudioContext). */
  push(samples: Float32Array, startTime: number): void {
    const { buffer, hop } = this;
    const offset = buffer.length - hop;
    for (let i = 0; i < samples.length; i++) {
      buffer[offset + this.fill] = this.lp.step(this.hp.step(samples[i]!));
      if (++this.fill === hop) {
        this.fill = 0;
        this.seen += hop;
        this.analyze(startTime + (i + 1) / this.sampleRate);
        buffer.copyWithin(0, hop);
      }
    }
  }

  private analyze(time: number): void {
    const { buffer, hop } = this;
    const end = buffer.length;
    let sum = 0;
    for (let i = end - hop; i < end; i++) sum += buffer[i]! * buffer[i]!;
    const db = toDb(sum / hop);
    const { freq, clarity } = this.detector.detect(buffer.subarray(end - this.windowSize, end));
    const voiced = freq > 0 && clarity > 0.9;

    // Plancher de bruit : descend vite, remonte lentement. Pendant un son périodique il ne remonte
    // presque pas (note tenue), mais un ronflement constant finit quand même par passer dessous.
    const dt = hop / this.sampleRate;
    if (db < this.floorDb) this.floorDb += (db - this.floorDb) * 0.3;
    else this.floorDb = Math.min(db, this.floorDb + (voiced ? 0.7 : 2.5) * dt);
    this.floorDb = Math.max(-90, Math.min(-42, this.floorDb));
    const gateDb = Math.max(-78, this.floorDb + (clarity > 0.94 ? 3 : 6));

    const strength = this.onsets.process(buffer.subarray(end - this.onsets.windowSize, end));
    const warm = this.seen >= 2048;
    let onsetTime: number | undefined;
    if (strength > 0 && warm && db > gateDb - 3 && time - this.lastOnset > 0.065) {
      onsetTime = this.locate(time);
      this.lastOnset = time;
    }
    const frame: PitchFrame = {
      time, freq, clarity, db, gateDb,
      midi: freq > 0 ? freqToMidi(freq) : 0,
      onset: onsetTime !== undefined,
    };
    const found = this.tracker.push(frame, onsetTime);
    const events = this.o.validator?.push(frame, { window: buffer, strength, magnitude: this.onsets.magnitude, binHz: this.sampleRate / this.onsets.windowSize }, found) ?? found;
    this.o.onFrame?.(frame);
    if (this.o.onEvent) for (const e of events) this.o.onEvent(e);
    const poly = this.o.polyphonic;
    if (poly && this.o.onPolyphonic) this.o.onPolyphonic(poly.analyze(buffer.subarray(end - poly.windowSize, end), time));
  }

  /** Affine la position de l'attaque : plus forte montée d'énergie par tranches de 64 échantillons. */
  private locate(time: number): number {
    const { buffer } = this;
    const step = 64, span = this.onsets.windowSize, end = buffer.length;
    let best = -Infinity, at = end - this.hop, previous = 0;
    for (let i = end - span; i + step <= end; i += step) {
      let e = 0;
      for (let j = i; j < i + step; j++) e += buffer[j]! * buffer[j]!;
      const rise = Math.log(e + 1e-9) - Math.log(previous + 1e-9);
      if (i > end - span && rise * Math.sqrt(e) > best) {
        best = rise * Math.sqrt(e);
        at = i;
      }
      previous = e;
    }
    return time - (end - at) / this.sampleRate;
  }
}
