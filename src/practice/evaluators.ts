import type { NoteEvent } from '../audio/dsp/types.ts';

/** Une tentative sur une compétence : l'unité qui alimente la progression adaptative. */
export interface Attempt { skill: string; ok: boolean; ms: number }

/**
 * Juge asymétrique. Une note juste est validée tout de suite ; une note fausse n'est comptée
 * qu'après GRACE secondes, car le détecteur peut corriger sa lecture juste après l'attaque.
 */
export const GRACE = 0.2;

export type Verdict = { kind: 'hit'; event: NoteEvent } | { kind: 'wrong'; event: NoteEvent };

export class TargetJudge {
  private target = -1;
  private armedAt = -Infinity;
  private suspect: NoteEvent | null = null;

  /** @param armedAt les attaques antérieures à cet instant (s) sont ignorées (résonance, son de l'application). */
  arm(midi: number, armedAt: number): void {
    this.target = midi;
    this.armedAt = armedAt;
    this.suspect = null;
  }

  note(e: NoteEvent): Verdict | null {
    if (this.target < 0 || e.onsetTime < this.armedAt) return null;
    if (e.midi === this.target) {
      this.suspect = null;
      return { kind: 'hit', event: e };
    }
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
export interface TimedHit { index: number; /** Écart au temps théorique (s), négatif = en avance. */ delta: number }

/**
 * Appariement note jouée / note attendue dans une fenêtre temporelle. Pur et déterministe.
 * L'écart temporel est toujours mesuré, mais l'interface ne l'affiche qu'après calibrage.
 */
export class TimedMatcher {
  readonly targets: readonly TimedTarget[];
  readonly hits: Array<TimedHit | null>;
  readonly missed: boolean[];
  extras = 0;
  private readonly window: number;
  private readonly latency: number;

  /** @param latency aller-retour audio (s) : sortie + entrée, mesuré par calibrage. */
  constructor(targets: readonly TimedTarget[], latency: number, window = 0.2) {
    this.targets = targets;
    this.latency = latency;
    this.window = window;
    this.hits = targets.map(() => null);
    this.missed = targets.map(() => false);
  }

  private tolerance(i: number): number {
    const t = this.targets[i]!.time;
    const gap = Math.min(t - (this.targets[i - 1]?.time ?? -Infinity), (this.targets[i + 1]?.time ?? Infinity) - t);
    return Math.min(this.window, Math.max(0.09, gap * 0.5));
  }

  note(e: NoteEvent): TimedHit | null {
    const played = e.onsetTime - this.latency;
    let best: TimedHit | null = null;
    for (let i = 0; i < this.targets.length; i++) {
      const delta = played - this.targets[i]!.time;
      if (this.hits[i] || this.missed[i] || Math.abs(delta) > this.tolerance(i) || this.targets[i]!.midi !== e.midi) continue;
      if (!best || Math.abs(delta) < Math.abs(best.delta)) best = { index: i, delta };
    }
    if (best) this.hits[best.index] = best;
    else this.extras++;
    return best;
  }

  /** Marque manquées les notes dont la fenêtre est passée, délai de confirmation compris. */
  expire(now: number): number[] {
    const out: number[] = [];
    this.targets.forEach((t, i) => {
      if (this.hits[i] || this.missed[i] || now - this.latency < t.time + this.tolerance(i) + 0.25) return;
      this.missed[i] = true;
      out.push(i);
    });
    return out;
  }

  get accuracy(): number { return this.targets.length ? this.hits.filter(Boolean).length / this.targets.length : 0; }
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
