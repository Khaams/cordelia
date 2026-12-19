import type { Attempt } from './evaluators.ts';

/** État d'une compétence (une case du manche, un intervalle, un accord, un passage). */
export interface Skill {
  id: string;
  /** Maîtrise estimée, de 0 à 1 (moyenne exponentielle des réussites). */
  mastery: number;
  attempts: number;
  correct: number;
  /** Temps de réponse lissé (ms). */
  ms: number;
  /** Jours avant révision conseillée. */
  interval: number;
  lastSeen: number;
}

const DAY = 86_400_000;
export const newSkill = (id: string): Skill => ({ id, mastery: 0.3, attempts: 0, correct: 0, ms: 0, interval: 0, lastSeen: 0 });

export function updateSkill(s: Skill, a: Attempt, now: number): Skill {
  const rate = s.attempts < 5 ? 0.35 : 0.2; // apprend vite au début, se stabilise ensuite
  const mastery = s.mastery + rate * ((a.ok ? 1 : 0) - s.mastery);
  const due = now - s.lastSeen > s.interval * DAY * 0.8;
  const interval = !a.ok ? 0 : due ? Math.min(21, s.interval === 0 ? 1 : s.interval * 2) : s.interval;
  return {
    id: s.id, mastery, interval, lastSeen: now,
    attempts: s.attempts + 1,
    correct: s.correct + (a.ok ? 1 : 0),
    ms: a.ok ? (s.ms ? s.ms + 0.25 * (a.ms - s.ms) : a.ms) : s.ms,
  };
}

/** Besoin de travail, de 0 à ~1,6 : faible maîtrise, lenteur, révision en retard, nouveauté. */
export function need(s: Skill | undefined, now: number): number {
  if (!s || s.attempts === 0) return 0.75;
  const overdue = s.interval > 0 ? Math.min(1, Math.max(0, (now - s.lastSeen) / DAY / s.interval - 1)) : 0;
  const slow = Math.min(1, Math.max(0, (s.ms - 2500) / 5000));
  return (1 - s.mastery) + 0.25 * slow + 0.35 * overdue;
}

/** Tirage pondéré par le besoin. Ne répète jamais le dernier item si un autre existe. */
export function pickNext<T>(pool: readonly T[], idOf: (t: T) => string, skills: ReadonlyMap<string, Skill>, last: T | null, now: number, random = Math.random): T {
  if (!pool.length) throw new Error('sélection vide');
  const options = pool.length > 1 && last ? pool.filter((p) => idOf(p) !== idOf(last)) : pool;
  const weights = options.map((p) => 0.08 + need(skills.get(idOf(p)), now) ** 2);
  let r = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < options.length; i++) if ((r -= weights[i]!) <= 0) return options[i]!;
  return options[options.length - 1]!;
}

/** Tempo du prochain passage, en fraction du tempo d'origine. */
export function nextTempo(current: number, accuracy: number): number {
  const factor = accuracy >= 0.92 ? 1.08 : accuracy >= 0.8 ? 1.03 : accuracy >= 0.6 ? 0.94 : 0.85;
  return Math.round(Math.min(1.2, Math.max(0.5, current * factor)) * 100) / 100;
}

/** Mesure la plus fragile d'un passage, si elle mérite une boucle ciblée. */
export function weakestBar(results: ReadonlyArray<{ bar: number; ok: boolean }>): { bar: number; accuracy: number } | null {
  const bars = new Map<number, [ok: number, n: number]>();
  for (const r of results) {
    const b = bars.get(r.bar) ?? [0, 0];
    bars.set(r.bar, [b[0] + (r.ok ? 1 : 0), b[1] + 1]);
  }
  let worst: { bar: number; accuracy: number } | null = null;
  for (const [bar, [ok, n]] of bars) if (!worst || ok / n < worst.accuracy) worst = { bar, accuracy: ok / n };
  return worst && worst.accuracy < 0.8 ? worst : null;
}
