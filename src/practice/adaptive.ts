import { RETENTION_DELAY, type AttemptRecord } from './attempts.ts';

/**
 * État d'une compétence (une case du manche, un intervalle, un accord, un morceau).
 * L'aide et l'autonomie sont suivies séparément : réussir avec un indice ne prouve pas que l'on sait faire seul.
 */
export interface Skill {
  id: string;
  /** Réussite récente sans aide, de 0 à 1 (moyenne exponentielle). */
  mastery: number;
  /** Réussite récente avec ou sans aide : sert à retirer l'aide progressivement. */
  guided: number;
  /** Tentatives et réussites sans aide. */
  attempts: number;
  correct: number;
  /** Réussites aidées. */
  helped: number;
  /** Temps de réponse lissé sans aide (ms). */
  ms: number;
  /** Jours avant révision conseillée. */
  interval: number;
  lastSeen: number;
  /** Dernière réussite sans aide. */
  lastSolo: number;
  /** Jours distincts avec au moins une réussite sans aide. */
  days: number;
  /** Réussites sans aide après une nuit ou plus sans y toucher. */
  retained: number;
  /** Activités où la compétence a été réussie sans aide : indice de transfert. */
  activities: string[];
  /** Valeurs de la première version, où réussites aidées et autonomes étaient confondues. */
  v1?: { mastery: number; attempts: number; correct: number };
}

const DAY = 86_400_000;
export const newSkill = (id: string): Skill => ({
  id, mastery: 0.3, guided: 0.3, attempts: 0, correct: 0, helped: 0, ms: 0, interval: 0, lastSeen: 0, lastSolo: 0, days: 0, retained: 0, activities: [],
});
/** Compétence de la première version : le niveau devient un point de départ à confirmer, rien n'est effacé. */
export const migrateSkill = (s: { id: string; mastery: number; attempts: number; correct: number; ms: number; interval: number; lastSeen: number }): Skill => ({
  ...newSkill(s.id), mastery: s.mastery, guided: s.mastery, ms: s.ms, interval: s.interval, lastSeen: s.lastSeen, v1: { mastery: s.mastery, attempts: s.attempts, correct: s.correct },
});

const sameDay = (a: number, b: number): boolean => new Date(a).toDateString() === new Date(b).toDateString();
type Evidence = Pick<AttemptRecord, 'result' | 'assistance' | 'responseMs' | 'activity'>;

/** Une observation non évaluable laisse la compétence strictement inchangée. */
export function updateSkill(s: Skill, a: Evidence, now: number): Skill {
  if (a.result === 'non-evaluable') return s;
  const ok = a.result === 'reussi', solo = a.assistance === 'aucune', hit = ok ? 1 : 0;
  // Apprend vite au début, se stabilise ensuite.
  const rate = s.attempts < 5 ? 0.35 : 0.2, guidedRate = s.attempts + s.helped < 5 ? 0.35 : 0.2;
  const next: Skill = { ...s, guided: s.guided + guidedRate * (hit - s.guided), lastSeen: now };
  if (!solo) {
    // Une réussite aidée n'établit pas l'autonomie ; une erreur malgré l'aide, elle, est une vraie difficulté.
    if (ok) next.helped++;
    else { next.mastery = s.mastery + (rate / 2) * -s.mastery; next.interval = 0; }
    return next;
  }
  next.mastery = s.mastery + rate * (hit - s.mastery);
  next.attempts++;
  if (!ok) { next.interval = 0; return next; }
  const due = now - s.lastSeen > s.interval * DAY * 0.8;
  next.correct++;
  next.interval = due ? Math.min(45, s.interval === 0 ? 1 : s.interval * 2) : s.interval;
  if (a.responseMs !== undefined) next.ms = s.ms ? s.ms + 0.25 * (a.responseMs - s.ms) : a.responseMs;
  if (!s.lastSolo || !sameDay(s.lastSolo, now)) next.days++;
  if (s.lastSeen && now - s.lastSeen >= RETENTION_DELAY) next.retained++;
  if (!s.activities.includes(a.activity)) next.activities = [...s.activities, a.activity];
  next.lastSolo = now;
  return next;
}

/**
 * Étape d'une compétence. « Consolidé » exige des réussites sans aide sur plusieurs jours, après un délai :
 * cinq réussites de suite dans la même séance ne suffisent jamais.
 */
export type Stage = 'nouveau' | 'decouverte' | 'a-confirmer' | 'autonome' | 'consolide';
export function stageOf(s: Skill | undefined): Stage {
  if (!s || (!s.attempts && !s.helped && !s.v1)) return 'nouveau';
  if (s.mastery >= 0.75 && s.days >= 3 && s.retained >= 2) return 'consolide';
  if (s.mastery >= 0.7 && s.attempts >= 3) return 'autonome';
  return s.v1 && s.attempts < 3 ? 'a-confirmer' : 'decouverte';
}
export const STAGE_LABEL: Record<Stage, string> = { nouveau: 'Nouveau', decouverte: 'En découverte', 'a-confirmer': 'À confirmer', autonome: 'Réussi sans aide', consolide: 'Consolidé' };

/** Besoin de travail, de 0 à ~1,6 : faible maîtrise, lenteur, révision en retard, nouveauté. */
export function need(s: Skill | undefined, now: number): number {
  if (!s || (s.attempts === 0 && !s.helped && !s.v1)) return 0.75;
  const overdue = s.interval > 0 ? Math.min(1, Math.max(0, (now - s.lastSeen) / DAY / s.interval - 1)) : 0;
  const slow = Math.min(1, Math.max(0, (s.ms - 2500) / 5000));
  return (1 - s.mastery) + 0.25 * slow + 0.35 * overdue;
}
/** Révision conseillée : déjà réussie sans aide, et le délai prévu est écoulé. Vaut pour toutes les compétences. */
export const isDue = (s: Skill, now: number): boolean => s.interval > 0 && now - s.lastSeen >= s.interval * DAY;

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
