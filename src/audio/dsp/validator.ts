import { ActivityFeatures } from './activity.ts';
import { ACTIVITY_MODEL } from './activity-model.ts';
import type { AcousticObservation, AnalysisEvent, FrameAnalysis, NoteEvent, ObservationValidator, PitchFrame, Validity } from './types.ts';

/** Deux seuils sur le score « corde pincée » : au-dessus de `accept`, la note compte ; sous `reject`, ce n'est pas une guitare. */
export interface Thresholds { accept: number; reject: number; /** Exigence quand un son étranger domine déjà. */ noisy?: number }
export type Sensitivity = 'souple' | 'equilibre' | 'strict';
/** Réglés sur le jeu de réglage uniquement (docs/v2/ACOUSTIC_ROBUSTNESS.md). */
export const THRESHOLDS: Record<Sensitivity, Thresholds> = {
  souple: { accept: 0.4, noisy: 0.8, reject: 0.1 },
  equilibre: { accept: 0.6, noisy: 0.9, reject: 0.2 },
  strict: { accept: 0.9, noisy: 0.97, reject: 0.4 },
};
/** Au-dessus, un son étranger est considéré présent. */
export const FOREIGN = 0.5;

export interface ActivityModel { readonly mean: ArrayLike<number>; readonly scale: ArrayLike<number>; readonly layers: ReadonlyArray<{ readonly w: ReadonlyArray<ArrayLike<number>>; readonly b: ArrayLike<number> }> }
/** Scores de chaque origine possible, de somme 1. Ce ne sont pas des probabilités calibrées. */
export interface Origin { guitar: number; voice: number; other: number }
/** Perceptron à une couche cachée : environ 6 500 multiplications, une fois par note et non par trame. */
export function origin(x: Float32Array, model: ActivityModel = ACTIVITY_MODEL): Origin {
  const { mean, scale, layers } = model;
  if (x.length < mean.length) throw new Error(`${x.length} mesures, ${mean.length} attendues`);
  let a: ArrayLike<number> = Float32Array.from(mean, (mu, i) => Math.max(-4, Math.min(4, (x[i]! - mu) * scale[i]!)));
  layers.forEach((l, k) => {
    const out = new Float32Array(l.b.length);
    for (let u = 0; u < out.length; u++) {
      const row = l.w[u]!;
      let s = l.b[u]!;
      for (let j = 0; j < row.length; j++) s += row[j]! * a[j]!;
      out[u] = k === layers.length - 1 ? s : Math.tanh(s);
    }
    a = out;
  });
  const top = Math.max(a[0]!, a[1]!, a[2]!), [g, v, o] = [0, 1, 2].map((i) => Math.exp(a[i]! - top)) as [number, number, number], sum = g + v + o;
  return { guitar: g / sum, voice: v / sum, other: o / sum };
}

/**
 * @param foreign présence d'un son étranger juste avant cette note.
 * Dans le calme, rien ne suggère une voix : un timbre inhabituel est mis en doute, jamais écarté.
 * Le doute fait avancer l'exercice sans rien créditer ; l'écarter bloquerait quelqu'un qui joue juste.
 */
export function judge(guitar: number, foreign: number, t: Thresholds): Validity {
  const noisy = foreign >= FOREIGN;
  if (guitar >= (noisy ? t.noisy ?? t.accept : t.accept)) return 'valid';
  if (noisy && guitar < t.reject) return 'non-instrumental';
  return noisy ? 'contaminated' : 'uncertain';
}

/** Trames d'attente en cas de doute (~70 ms au plus), et rythme des relectures. */
const HOLD = 6, REREAD = 3;
/** Le soupçon monte à chaque son étranger (il en faut deux ou trois) et baisse à chaque note de guitare nette. */
const GROWTH = 0.4, RELIEF = 0.7;
const logit = (p: number): number => Math.log((p + 1e-6) / (1 - p + 1e-6));
const sigmoid = (z: number): number => 1 / (1 + Math.exp(-z));

export interface ValidatorOptions { thresholds?: Thresholds; /** Remplaçable par le banc d'essai. */ score?: (x: Float32Array) => Origin; hold?: number }

/**
 * Validation acoustique : note par note, d'après ce qui distingue une corde pincée d'une voix, d'un bruit ou d'une musique.
 * Elle ne coupe jamais la détection et ne modifie aucune hauteur : elle dit seulement ce que vaut l'observation.
 * Une corde nette est validée sans délai. En cas de doute, la note est relue deux fois pendant 70 ms avant le verdict.
 */
export class GuitarValidator implements ObservationValidator {
  private readonly features: ActivityFeatures;
  private readonly score: (x: Float32Array) => Origin;
  private readonly hold: number;
  private thresholds: Thresholds;
  /** Présence récente d'une voix ou d'un autre son étranger, de 0 à 1 : monte à chaque note rejetée, s'oublie en quelques secondes. */
  /** La dernière note conclue a-t-elle été écartée ? */
  private dropped = false;
  private voice = 0;
  private other = 0;
  private last = 0;
  private waiting: { e: NoteEvent; age: number; evidence: number[]; origin: Origin } | null = null;

  constructor(sampleRate: number, o: ValidatorOptions = {}) {
    this.features = new ActivityFeatures(sampleRate);
    this.thresholds = o.thresholds ?? THRESHOLDS.equilibre;
    this.score = o.score ?? origin;
    this.hold = o.hold ?? HOLD;
  }
  setThresholds(t: Thresholds): void { this.thresholds = t; }
  get ambience(): { voice: number; other: number } { return { voice: this.voice, other: this.other }; }
  reset(): void {
    this.features.reset();
    this.voice = this.other = 0;
    this.last = 0;
    this.waiting = null;
  }

  push(frame: PitchFrame, analysis: FrameAnalysis, events: AnalysisEvent[]): AnalysisEvent[] {
    this.features.frame(frame, analysis);
    const keep = this.last ? Math.exp(-(frame.time - this.last) / 2.5) : 1;
    this.voice *= keep;
    this.other *= keep;
    this.last = frame.time;

    const out: AnalysisEvent[] = [];
    let w = this.waiting;
    if (w && ++w.age % REREAD === 0 && !events.some((e) => e.type === 'note')) {
      this.read(w, analysis);
      if (w.age >= this.hold || this.mean(w) >= this.thresholds.accept) { out.push(this.conclude(w, frame)); this.waiting = null; }
    }
    for (const e of events) {
      if (e.type !== 'note') { out.push(e); continue; }
      w = this.waiting;
      if (w) {
        // Une correction remplace la lecture en attente : elle n'a jamais été publiée, la suivante n'a donc rien à corriger.
        if (e.revises) e.revises = false; else out.push(this.conclude(w, frame));
        this.waiting = null;
      } else if (!e.revises) this.features.noted(frame.time);
      else if (this.dropped) e.revises = false; // la lecture corrigée avait été écartée : personne ne l'a vue
      const fresh = { e, age: 0, evidence: [] as number[], origin: { guitar: 0, voice: 0, other: 0 } };
      this.read(fresh, analysis);
      const p = this.mean(fresh);
      if (p >= this.thresholds.accept || p < 0.002 || this.hold === 0) out.push(this.conclude(fresh, frame));
      else this.waiting = fresh;
    }
    return out;
  }

  private read(w: NonNullable<GuitarValidator['waiting']>, a: FrameAnalysis): void {
    w.origin = this.score(this.features.describe(w.e.onsetTime, w.e.midi + w.e.cents / 100, w.e.legato, a.window));
    w.evidence.push(logit(w.origin.guitar));
  }
  private mean(w: NonNullable<GuitarValidator['waiting']>): number { return sigmoid(w.evidence.reduce((a, b) => a + b, 0) / w.evidence.length); }

  private conclude(w: NonNullable<GuitarValidator['waiting']>, frame: PitchFrame): NoteEvent {
    const { e, origin: from } = w, guitar = this.mean(w), before = Math.max(this.voice, this.other);
    if (guitar < 0.5) {
      const parasite = from.voice + from.other + 1e-9;
      this.voice += GROWTH * (1 - guitar) * (from.voice / parasite) * (1 - this.voice);
      this.other += GROWTH * (1 - guitar) * (from.other / parasite) * (1 - this.other);
    } else if (guitar >= 0.9) {
      this.voice *= RELIEF;
      this.other *= RELIEF;
    }
    e.confirmedTime = frame.time;
    e.observation = {
      timestamp: e.onsetTime,
      detectedMidi: e.midi,
      onsetConfidence: e.legato ? 0 : Math.min(1, this.features.onsetStrength(e.onsetTime) / 3),
      pitchConfidence: e.clarity,
      guitarConfidence: guitar,
      speechConfidence: this.voice,
      estimatedSnrDb: e.db - frame.gateDb,
      validity: judge(guitar, before, this.thresholds),
    } satisfies AcousticObservation;
    this.dropped = e.observation!.validity === 'non-instrumental';
    return e;
  }
}
