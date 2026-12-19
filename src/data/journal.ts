import type { Skill } from '../practice/adaptive.ts';
import { contextOf, type Attempt, type AttemptRecord } from '../practice/attempts.ts';
import { withDb } from './db.ts';

/**
 * Journal local des tentatives. Il ne contient aucun son : seulement ce qui a été demandé, entendu et conclu.
 * Conservation : 400 jours et 60 000 tentatives au plus. L'état des compétences, lui, n'est jamais effacé par le temps.
 */
export const KEEP_DAYS = 400, KEEP_COUNT = 60_000;
const DAY = 86_400_000;

/** Complète une tentative : contexte, séance, rang dans la séance. */
export function complete(a: Attempt, o: { now: number; session: string; skill: Skill | undefined; repetition: number }): AttemptRecord {
  const { performance: _p, exploration: _e, ...rest } = a;
  return { ...rest, v: 1, ts: o.now, session: o.session, context: contextOf(a, o.skill, o.now), repetition: o.repetition };
}
export const append = (r: AttemptRecord): Promise<unknown> => withDb((d) => d.add('attempts', r));
export const allAttempts = (): Promise<AttemptRecord[]> => withDb((d) => d.getAllFromIndex('attempts', 'ts'));
export const attemptsSince = (ts: number): Promise<AttemptRecord[]> => withDb((d) => d.getAllFromIndex('attempts', 'ts', IDBKeyRange.lowerBound(ts)));
export const attemptsOf = (skill: string): Promise<AttemptRecord[]> => withDb((d) => d.getAllFromIndex('attempts', 'evaluated', skill));
export const attemptsIn = (session: string): Promise<AttemptRecord[]> => withDb((d) => d.getAllFromIndex('attempts', 'session', session));

/** Applique la durée de conservation. @returns nombre de tentatives retirées. */
export const prune = (now: number, days = KEEP_DAYS, count = KEEP_COUNT): Promise<number> => withDb(async (d) => {
  const tx = d.transaction('attempts', 'readwrite'), index = tx.store.index('ts');
  let excess = (await tx.store.count()) - count, removed = 0;
  for (let c = await index.openCursor(); c && (c.key < now - days * DAY || excess > 0); c = await c.continue()) {
    await c.delete();
    excess--;
    removed++;
  }
  await tx.done;
  return removed;
});
