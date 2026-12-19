import { useSyncExternalStore } from 'react';
import { newSkill, updateSkill, type Skill } from '../practice/adaptive.ts';
import type { Attempt, AttemptRecord } from '../practice/attempts.ts';
import { starsFor, type TimingSummary } from '../practice/evaluators.ts';
import { mergeLesson, type LessonProgress, type SessionRecord } from '../practice/progress.ts';
import { DEFAULT_SETTINGS, eraseAll, loadAll, replaceAll, withDb, type FullSnapshot, type Paused, type Riff, type Settings, type Snapshot } from './db.ts';
import { allAttempts, append, complete, prune } from './journal.ts';

export interface AppData {
  ready: boolean;
  /** Message si IndexedDB est indisponible : l'application reste utilisable, mais ne retient rien. */
  storageError: string | null;
  settings: Settings;
  skills: ReadonlyMap<string, Skill>;
  lessons: ReadonlyMap<string, LessonProgress>;
  sessions: readonly SessionRecord[];
  riffs: readonly Riff[];
  paused: readonly Paused[];
}
export interface ActivityResult {
  kind: string; lessonId: string | null; accuracy: number; notes: number; startedAt: number;
  timing?: TimingSummary | null;
  session?: string;
  /** Faux : exercice quitté en route. La séance est gardée, la leçon n'est pas validée. */
  completed?: boolean;
  durationMs?: number;
  errors?: SessionRecord['errors'];
}

let data: AppData = { ready: false, storageError: null, settings: DEFAULT_SETTINGS, skills: new Map(), lessons: new Map(), sessions: [], riffs: [], paused: [] };
const listeners = new Set<() => void>();
const set = (patch: Partial<AppData>): void => { data = { ...data, ...patch }; listeners.forEach((f) => f()); };
export const getData = (): AppData => data;
export const useData = (): AppData => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, getData);

const fail = (e: unknown): void => set({ storageError: e instanceof Error ? e.message : String(e) });
const write = (op: Promise<unknown>): Promise<void> => op.then(() => { if (data.storageError) set({ storageError: null }); }, fail);

function apply(s: Snapshot): void {
  set({
    ready: true, settings: s.settings, sessions: s.sessions, riffs: s.riffs, paused: s.paused,
    skills: new Map(s.skills.map((x) => [x.id, x])), lessons: new Map(s.lessons.map((x) => [x.id, x])),
  });
}
export async function loadData(): Promise<void> {
  try { apply(await loadAll()); } catch (e) { set({ ready: true }); fail(e); return; }
  // Application tuée en plein exercice : le point de reprise existe, la séance non. On la reconstitue.
  for (const p of data.paused) {
    if (data.sessions.some((s) => s.session === p.session)) continue;
    const r = p.request as { lessonId?: string | null; activity?: { kind?: string } }, s = p.state as { done?: number; correct?: number; unclear?: number };
    const judged = (s.done ?? 0) - (s.unclear ?? 0);
    await recordSession({ kind: r.activity?.kind ?? 'hunt', lessonId: r.lessonId ?? null, accuracy: judged > 0 ? Math.min(1, (s.correct ?? 0) / judged) : 0, notes: p.done, startedAt: p.startedAt, durationMs: p.elapsedMs, session: p.session, completed: false });
  }
  void prune(Date.now()).catch(() => undefined);
}

export function saveSettings(patch: Partial<Settings>): Promise<void> {
  const settings = { ...data.settings, ...patch };
  set({ settings });
  return write(withDb((d) => d.put('settings', settings, 'main')));
}

/* ---------- Tentatives et séances ---------- */

const newId = (): string => (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
let session = { id: newId(), seen: new Map<string, number>() };
/** Ouvre une séance, ou reprend celle d'un exercice interrompu. @returns son identifiant. */
export function openSession(id = newId()): string {
  session = { id, seen: new Map() };
  return id;
}

/**
 * Consigne une tentative et met à jour les seules compétences qu'elle évalue.
 * Écrite aussitôt : une interruption d'iPadOS ne fait perdre aucune donnée.
 */
export function recordAttempt(a: Attempt): AttemptRecord {
  const now = Date.now(), main = a.evaluated[0] ?? a.skills[0] ?? a.activity, repetition = (session.seen.get(main) ?? 0) + 1;
  session.seen.set(main, repetition);
  const record = complete(a, { now, session: session.id, skill: data.skills.get(main), repetition });
  const changed = a.evaluated.flatMap((id) => {
    const before = data.skills.get(id) ?? newSkill(id), after = updateSkill(before, record, now);
    return after === before ? [] : [after];
  });
  if (changed.length) set({ skills: new Map([...data.skills, ...changed.map((s) => [s.id, s] as const)]) });
  void write(Promise.all([append(record), withDb(async (d) => {
    const tx = d.transaction('skills', 'readwrite');
    await Promise.all([...changed.map((s) => tx.store.put(s)), tx.done]);
  })]));
  return record;
}

export async function recordSession(r: ActivityResult): Promise<number> {
  const now = Date.now(), completed = r.completed !== false, stars = completed ? starsFor(r.accuracy) : 0;
  const record: SessionRecord = {
    ts: r.startedAt, kind: r.kind, lessonId: r.lessonId, accuracy: r.accuracy, stars, notes: r.notes, completed,
    durationMs: Math.min(r.durationMs ?? now - r.startedAt, 3_600_000),
    ...(r.session ? { session: r.session } : {}),
    ...(r.errors ? { errors: r.errors } : {}),
    ...(r.timing ? { timing: { meanMs: r.timing.meanMs, spreadMs: r.timing.spreadMs } } : {}),
  };
  const lessons = new Map(data.lessons);
  if (r.lessonId && completed) lessons.set(r.lessonId, mergeLesson(lessons.get(r.lessonId), r.lessonId, stars, r.accuracy, now));
  // Un exercice repris puis quitté plusieurs fois ne compte qu'une séance.
  const known = data.sessions.find((s) => s.session && s.session === r.session);
  set({ lessons, sessions: [...data.sessions.filter((s) => s !== known), record] });
  await write(withDb(async (d) => {
    const tx = d.transaction(['sessions', 'lessons'], 'readwrite');
    const [id] = await Promise.all([
      known?.id ? tx.objectStore('sessions').put({ ...record, id: known.id }) : tx.objectStore('sessions').add(record),
      ...(r.lessonId && completed ? [tx.objectStore('lessons').put(lessons.get(r.lessonId)!)] : []), tx.done,
    ]);
    set({ sessions: data.sessions.map((s) => (s === record ? { ...record, id: id as number } : s)) });
  }));
  return stars;
}

const KEEP_PAUSED = 6, PAUSED_DAYS = 30;
/** Garde de quoi reprendre un exercice. Les plus anciens s'effacent d'eux-mêmes. */
export async function pauseExercise(p: Paused): Promise<void> {
  const keep = [p, ...data.paused.filter((x) => x.key !== p.key)].filter((x) => p.ts - x.ts < PAUSED_DAYS * 86_400_000).slice(0, KEEP_PAUSED);
  const gone = data.paused.filter((x) => !keep.some((k) => k.key === x.key));
  set({ paused: keep });
  await write(withDb(async (d) => {
    const tx = d.transaction('paused', 'readwrite');
    await Promise.all([tx.store.put(p), ...gone.map((x) => tx.store.delete(x.key)), tx.done]);
  }));
}
export async function forgetPaused(key: string): Promise<void> {
  if (!data.paused.some((p) => p.key === key)) return;
  set({ paused: data.paused.filter((p) => p.key !== key) });
  await write(withDb((d) => d.delete('paused', key)));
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

/* ---------- Sauvegarde ---------- */

const current = (): Snapshot => ({
  settings: data.settings, skills: [...data.skills.values()], lessons: [...data.lessons.values()], sessions: [...data.sessions], riffs: [...data.riffs], paused: [...data.paused],
});
export const snapshot = async (): Promise<FullSnapshot> => ({ ...current(), attempts: await allAttempts() });
export async function restore(s: FullSnapshot): Promise<void> {
  // La latence dépend de l'appareil : une sauvegarde venue d'un autre iPad ne doit pas l'imposer.
  const next = { ...s, settings: { ...s.settings, roundTrip: data.settings.roundTrip, onboarded: true } };
  await replaceAll(next);
  apply(next);
}
/** Efface toutes les données de cet appareil. Irréversible. */
export async function eraseEverything(): Promise<void> {
  await eraseAll();
  openSession();
  apply({ settings: { ...DEFAULT_SETTINGS, onboarded: true }, skills: [], lessons: [], sessions: [], riffs: [], paused: [] });
}
