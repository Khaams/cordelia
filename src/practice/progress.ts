export interface SessionRecord {
  id?: number;
  /** Début (ms epoch). */
  ts: number;
  kind: string;
  lessonId: string | null;
  accuracy: number;
  stars: number;
  durationMs: number;
  notes: number;
  /** Faux si l'exercice a été quitté avant la fin. */
  completed: boolean;
  /** Identifiant commun aux tentatives de la séance, absent avant la version 2. */
  session?: string;
  /** Notes de trop, oubliées, remplacées, et tentatives que le son ne permettait pas de juger. */
  errors?: { insertions: number; omissions: number; substitutions: number; unclear: number };
  /** Régularité rythmique, présente seulement si la latence était calibrée. */
  timing?: { meanMs: number; spreadMs: number };
}
export interface LessonProgress { id: string; stars: number; best: number; plays: number; completedAt: number }

export const dayKey = (ts: number): string => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const previousDay = (ts: number): number => {
  const d = new Date(ts);
  d.setDate(d.getDate() - 1); // respecte les changements d'heure
  return d.getTime();
};

/** Jours consécutifs de pratique. Aujourd'hui sans pratique ne rompt pas encore la série. */
export function streak(sessions: readonly SessionRecord[], now: number): number {
  const days = new Set(sessions.map((s) => dayKey(s.ts)));
  let cursor = now, count = 0;
  if (!days.has(dayKey(cursor))) cursor = previousDay(cursor);
  while (days.has(dayKey(cursor))) {
    count++;
    cursor = previousDay(cursor);
  }
  return count;
}

export function minutesPerDay(sessions: readonly SessionRecord[], now: number, days: number): Array<{ key: string; ts: number; minutes: number }> {
  const out: Array<{ key: string; ts: number; minutes: number }> = [];
  for (let i = 0, t = now; i < days; i++, t = previousDay(t)) out.unshift({ key: dayKey(t), ts: t, minutes: 0 });
  const index = new Map(out.map((d) => [d.key, d]));
  for (const s of sessions) {
    const d = index.get(dayKey(s.ts));
    if (d) d.minutes += s.durationMs / 60000;
  }
  return out;
}

export function mergeLesson(old: LessonProgress | undefined, id: string, stars: number, accuracy: number, now: number): LessonProgress {
  return {
    id, stars: Math.max(old?.stars ?? 0, stars), best: Math.max(old?.best ?? 0, accuracy), plays: (old?.plays ?? 0) + 1,
    completedAt: old?.completedAt || (stars > 0 ? now : 0),
  };
}

/** Première leçon sans étoile : celle à proposer maintenant. */
export const currentLesson = (order: readonly string[], done: ReadonlyMap<string, LessonProgress>): string | null =>
  order.find((id) => !(done.get(id)?.stars)) ?? null;
