import type { NoteEvent, Validity } from '../audio/dsp/types.ts';

/**
 * Juge asymétrique. Une note juste est validée tout de suite ; une note fausse n'est comptée
 * qu'après GRACE secondes, car le détecteur peut corriger sa lecture juste après l'attaque.
 */
export const GRACE = 0.2;
/** Juste après une réussite, la corde précédente résonne encore : la réentendre n'est pas une erreur (s). */
const RINGING = 1;

const validityOf = (e: NoteEvent): Validity => e.observation?.validity ?? 'valid';
const doubtful = (v: Validity): boolean => v === 'uncertain' || v === 'contaminated';

/**
 * - `hit` : la note demandée. `credited` est faux si le son était douteux : l'exercice avance, rien n'est porté au crédit de l'élève.
 * - `wrong` : une autre note, jouée sans ambiguïté sur une guitare.
 * - `ignored` : son étranger ou douteux. Jamais une erreur.
 */
export type Verdict = { kind: 'hit'; event: NoteEvent; credited: boolean } | { kind: 'wrong'; event: NoteEvent } | { kind: 'ignored'; event: NoteEvent };

export class TargetJudge {
  private target = -1;
  private previous = -1;
  private armedAt = -Infinity;
  private suspect: NoteEvent | null = null;

  /** @param armedAt les attaques antérieures à cet instant (s) sont ignorées (résonance, son de l'application). */
  arm(midi: number, armedAt: number): void {
    this.previous = this.target;
    this.target = midi;
    this.armedAt = armedAt;
    this.suspect = null;
  }

  note(e: NoteEvent): Verdict | null {
    if (this.target < 0 || e.onsetTime < this.armedAt) return null;
    const v = validityOf(e);
    if (e.midi === this.target && (v === 'valid' || doubtful(v))) {
      this.suspect = null;
      return { kind: 'hit', event: e, credited: v === 'valid' };
    }
    const ringing = e.midi === this.previous && e.onsetTime - this.armedAt < RINGING;
    if (v !== 'valid' || ringing) return { kind: 'ignored', event: e };
    const previous = this.suspect;
    this.suspect = e;
    return previous && !e.revises ? { kind: 'wrong', event: previous } : null;
  }

  /** À appeler régulièrement : transforme une lecture douteuse non corrigée en erreur. */
  tick(now: number): Verdict | null {
    if (!this.suspect || now - this.suspect.confirmedTime < GRACE) return null;
    const event = this.suspect;
    this.suspect = null;
    return { kind: 'wrong', event };
  }
}

/* ---------- Jeu en rythme ---------- */

export interface TimedTarget { time: number; midi: number }
export interface TimedHit { index: number; /** Écart au temps théorique (s), négatif = en avance. */ delta: number; credited: boolean; event: NoteEvent }
/** Note attendue mais pas obtenue : autre note à sa place, rien, ou son trop douteux pour trancher. */
export interface TimedMiss { index: number; why: 'substitution' | 'omission' | 'non-evaluable'; heard?: number }

/**
 * Appariement note jouée / note attendue dans une fenêtre temporelle. Pur et déterministe.
 * L'écart temporel est toujours mesuré, mais l'interface ne l'affiche qu'après calibrage.
 */
export class TimedMatcher {
  readonly targets: readonly TimedTarget[];
  readonly hits: Array<TimedHit | null>;
  readonly misses: Array<TimedMiss | null>;
  /** Notes de guitare jouées en trop, sans cible proche. */
  insertions = 0;
  /** Sons étrangers ou douteux laissés de côté. */
  ignored = 0;
  private readonly window: number;
  private readonly latency: number;
  private readonly instead: Array<number | undefined>;
  private readonly doubt: boolean[];

  /** @param latency aller-retour audio (s) : sortie + entrée, mesuré par calibrage. */
  constructor(targets: readonly TimedTarget[], latency: number, window = 0.2) {
    this.targets = targets;
    this.latency = latency;
    this.window = window;
    this.hits = targets.map(() => null);
    this.misses = targets.map(() => null);
    this.instead = targets.map(() => undefined);
    this.doubt = targets.map(() => false);
  }

  private tolerance(i: number): number {
    const t = this.targets[i]!.time;
    const gap = Math.min(t - (this.targets[i - 1]?.time ?? -Infinity), (this.targets[i + 1]?.time ?? Infinity) - t);
    return Math.min(this.window, Math.max(0.09, gap * 0.5));
  }
  /** Cible libre la plus proche dans le temps, parmi celles que `accept` retient. */
  private nearest(played: number, accept: (i: number) => boolean): { index: number; delta: number } | null {
    let best: { index: number; delta: number } | null = null;
    for (let i = 0; i < this.targets.length; i++) {
      const delta = played - this.targets[i]!.time;
      if (this.hits[i] || this.misses[i] || Math.abs(delta) > this.tolerance(i) || !accept(i)) continue;
      if (!best || Math.abs(delta) < Math.abs(best.delta)) best = { index: i, delta };
    }
    return best;
  }

  note(e: NoteEvent): TimedHit | null {
    const played = e.onsetTime - this.latency, v = validityOf(e), credited = v === 'valid';
    if (credited || doubtful(v)) {
      const best = this.nearest(played, (i) => this.targets[i]!.midi === e.midi);
      if (best) return (this.hits[best.index] = { ...best, credited, event: e });
    }
    const near = this.nearest(played, () => true);
    if (!credited) {
      this.ignored++;
      if (near) this.doubt[near.index] = true;
    } else if (near && this.instead[near.index] === undefined) this.instead[near.index] = e.midi;
    else this.insertions++;
    return null;
  }

  /**
   * Classe les notes dont la fenêtre est passée, délai de confirmation compris.
   * @param masked un son étranger couvre la guitare en ce moment : une absence ne prouve alors rien.
   */
  expire(now: number, masked = false): TimedMiss[] {
    const out: TimedMiss[] = [];
    this.targets.forEach((t, i) => {
      if (this.hits[i] || this.misses[i] || now - this.latency < t.time + this.tolerance(i) + 0.28) return;
      const heard = this.instead[i];
      out.push(this.misses[i] = heard !== undefined ? { index: i, why: 'substitution', heard } : { index: i, why: this.doubt[i] || masked ? 'non-evaluable' : 'omission' });
    });
    return out;
  }

  get settled(): number { return this.targets.filter((_, i) => this.hits[i] || this.misses[i]).length; }
  /** Part de notes justes parmi celles que le son permettait de juger. */
  get accuracy(): number {
    const right = this.hits.filter((h) => h?.credited).length, wrong = this.misses.filter((m) => m && m.why !== 'non-evaluable').length;
    return right + wrong ? right / (right + wrong) : 0;
  }
}

export interface TimingSummary { count: number; meanMs: number; spreadMs: number }
export function summarizeTiming(deltas: readonly number[]): TimingSummary | null {
  if (deltas.length < 4) return null;
  const mean = deltas.reduce((a, b) => a + b, 0) / deltas.length;
  const sd = Math.sqrt(deltas.reduce((a, b) => a + (b - mean) ** 2, 0) / deltas.length);
  return { count: deltas.length, meanMs: mean * 1000, spreadMs: sd * 1000 };
}

/* ---------- Calibrage de latence ---------- */

export interface LatencyEstimate { roundTrip: number; spread: number; matched: number; reliable: boolean }
/** Aller-retour médian entre des clics émis et les attaques captées. Refuse les mesures dispersées ou rares. */
export function estimateRoundTrip(clicks: readonly number[], onsets: readonly number[], maxLatency = 0.45): LatencyEstimate {
  const delays = clicks.flatMap((c) => {
    const o = onsets.filter((t) => t > c - 0.005 && t - c < maxLatency)[0];
    return o === undefined ? [] : [o - c];
  }).sort((a, b) => a - b);
  const at = (p: number): number => delays[Math.min(delays.length - 1, Math.floor(delays.length * p))] ?? 0;
  const spread = at(0.75) - at(0.25);
  return { roundTrip: Math.max(0, at(0.5)), spread, matched: delays.length, reliable: delays.length >= Math.ceil(clicks.length * 0.6) && spread < 0.015 };
}

export const starsFor = (accuracy: number): 0 | 1 | 2 | 3 => (accuracy >= 0.92 ? 3 : accuracy >= 0.78 ? 2 : accuracy >= 0.55 ? 1 : 0);
