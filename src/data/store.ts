import { useSyncExternalStore } from 'react';
import { newSkill, updateSkill, type Skill } from '../practice/adaptive.ts';
import type { Attempt, TimingSummary } from '../practice/evaluators.ts';
import { starsFor } from '../practice/evaluators.ts';
import { mergeLesson, type LessonProgress, type SessionRecord } from '../practice/progress.ts';
import { DEFAULT_SETTINGS, loadAll, replaceAll, withDb, type Riff, type Settings, type Snapshot } from './db.ts';

export interface AppData {
  ready: boolean;
  /** Message si IndexedDB est indisponible : l'application reste utilisable, mais ne retient rien. */
  storageError: string | null;
  settings: Settings;
  skills: ReadonlyMap<string, Skill>;
  lessons: ReadonlyMap<string, LessonProgress>;
  sessions: readonly SessionRecord[];
  riffs: readonly Riff[];
}
export interface ActivityResult { kind: string; lessonId: string | null; accuracy: number; notes: number; startedAt: number; timing?: TimingSummary | null }

let data: AppData = { ready: false, storageError: null, settings: DEFAULT_SETTINGS, skills: new Map(), lessons: new Map(), sessions: [], riffs: [] };
const listeners = new Set<() => void>();
const set = (patch: Partial<AppData>): void => { data = { ...data, ...patch }; listeners.forEach((f) => f()); };
export const getData = (): AppData => data;
export const useData = (): AppData => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, getData);

const fail = (e: unknown): void => set({ storageError: e instanceof Error ? e.message : String(e) });
const write = (op: Promise<unknown>): Promise<void> => op.then(() => { if (data.storageError) set({ storageError: null }); }, fail);

function apply(s: Snapshot): void {
  set({
    ready: true, settings: s.settings, sessions: s.sessions, riffs: s.riffs,
    skills: new Map(s.skills.map((x) => [x.id, x])), lessons: new Map(s.lessons.map((x) => [x.id, x])),
  });
}
export async function loadData(): Promise<void> {
  try { apply(await loadAll()); } catch (e) { set({ ready: true }); fail(e); }
}

export function saveSettings(patch: Partial<Settings>): Promise<void> {
  const settings = { ...data.settings, ...patch };
  set({ settings });
  return write(withDb((d) => d.put('settings', settings, 'main')));
}

/** Enregistrée à chaque tentative : une interruption d'iPadOS ne fait perdre aucune donnée. */
export function recordAttempt(a: Attempt): void {
  const skill = updateSkill(data.skills.get(a.skill) ?? newSkill(a.skill), a, Date.now());
  set({ skills: new Map(data.skills).set(a.skill, skill) });
  void write(withDb((d) => d.put('skills', skill)));
}

export async function recordSession(r: ActivityResult): Promise<number> {
  const now = Date.now(), stars = starsFor(r.accuracy);
  const record: SessionRecord = {
    ts: r.startedAt, kind: r.kind, lessonId: r.lessonId, accuracy: r.accuracy, stars, notes: r.notes,
    durationMs: Math.min(now - r.startedAt, 3_600_000),
    ...(r.timing ? { timing: { meanMs: r.timing.meanMs, spreadMs: r.timing.spreadMs } } : {}),
  };
  const lessons = new Map(data.lessons);
  if (r.lessonId) lessons.set(r.lessonId, mergeLesson(lessons.get(r.lessonId), r.lessonId, stars, r.accuracy, now));
  set({ sessions: [...data.sessions, record], lessons });
  await write(withDb(async (d) => {
    const tx = d.transaction(['sessions', 'lessons'], 'readwrite');
    await Promise.all([tx.objectStore('sessions').add(record), ...(r.lessonId ? [tx.objectStore('lessons').put(lessons.get(r.lessonId)!)] : []), tx.done]);
  }));
  return stars;
}

export async function addRiff(r: Riff): Promise<void> {
  await write(withDb(async (d) => {
    const id = await d.add('riffs', r);
    set({ riffs: [...data.riffs, { ...r, id }] });
  }));
}
export async function deleteRiff(id: number): Promise<void> {
  set({ riffs: data.riffs.filter((r) => r.id !== id) });
  await write(withDb((d) => d.delete('riffs', id)));
}

export const snapshot = (): Snapshot => ({
  settings: data.settings, skills: [...data.skills.values()], lessons: [...data.lessons.values()], sessions: [...data.sessions], riffs: [...data.riffs],
});
export async function restore(s: Snapshot): Promise<void> {
  // La latence dépend de l'appareil : une sauvegarde venue d'un autre iPad ne doit pas l'imposer.
  const next = { ...s, settings: { ...s.settings, roundTrip: data.settings.roundTrip, onboarded: true } };
  await replaceAll(next);
  apply(next);
}
