import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Skill } from '../practice/adaptive.ts';
import type { LessonProgress, SessionRecord } from '../practice/progress.ts';

export interface Riff { id?: number; ts: number; name: string; bpm: number; notes: Array<{ t: number; midi: number }> }
export interface Settings {
  notation: 'fr' | 'en';
  a4: number;
  /** Aller-retour audio mesuré (s), null tant que le calibrage n'a pas été fait sur cet appareil. */
  roundTrip: number | null;
  clickVolume: number;
  dailyGoal: number;
  onboarded: boolean;
  lastBackup: number;
  wakeLock: boolean;
  tempo: Record<string, number>;
}
export const DEFAULT_SETTINGS: Settings = {
  notation: 'fr', a4: 440, roundTrip: null, clickVolume: 0.8, dailyGoal: 10, onboarded: false, lastBackup: 0, wakeLock: true, tempo: {},
};

interface Schema extends DBSchema {
  settings: { key: string; value: unknown };
  skills: { key: string; value: Skill };
  lessons: { key: string; value: LessonProgress };
  sessions: { key: number; value: SessionRecord; indexes: { ts: number } };
  riffs: { key: number; value: Riff };
}
let opening: Promise<IDBPDatabase<Schema>> | null = null;

export function db(): Promise<IDBPDatabase<Schema>> {
  opening ??= openDB<Schema>('cordelia', 1, {
    upgrade(d) {
      d.createObjectStore('settings');
      d.createObjectStore('skills', { keyPath: 'id' });
      d.createObjectStore('lessons', { keyPath: 'id' });
      d.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true }).createIndex('ts', 'ts');
      d.createObjectStore('riffs', { keyPath: 'id', autoIncrement: true });
    },
    // Safari peut fermer la connexion en arrière-plan : on rouvrira à la prochaine opération.
    terminated() { opening = null; },
    blocking() { void opening?.then((d) => d.close()); opening = null; },
  }).catch((e: unknown) => { opening = null; throw e; });
  return opening;
}
/** Rejoue une opération une fois si la connexion a été coupée pendant une mise en veille. */
export async function withDb<T>(op: (d: IDBPDatabase<Schema>) => Promise<T>): Promise<T> {
  try {
    return await op(await db());
  } catch (e) {
    if (!(e instanceof DOMException) || !['InvalidStateError', 'UnknownError', 'AbortError'].includes(e.name)) throw e;
    opening = null;
    return op(await db());
  }
}

export interface Snapshot { settings: Settings; skills: Skill[]; lessons: LessonProgress[]; sessions: SessionRecord[]; riffs: Riff[] }
export const loadAll = (): Promise<Snapshot> => withDb(async (d) => {
  const [settings, skills, lessons, sessions, riffs] = await Promise.all([
    d.get('settings', 'main'), d.getAll('skills'), d.getAll('lessons'), d.getAllFromIndex('sessions', 'ts'), d.getAll('riffs'),
  ]);
  return { settings: { ...DEFAULT_SETTINGS, ...(settings as Partial<Settings> | undefined) }, skills, lessons, sessions, riffs };
});

/** Remplace tout en une seule transaction : un échec laisse les données d'origine intactes. */
export const replaceAll = (s: Snapshot): Promise<void> => withDb(async (d) => {
  const tx = d.transaction(['settings', 'skills', 'lessons', 'sessions', 'riffs'], 'readwrite');
  await Promise.all([
    tx.objectStore('skills').clear(), tx.objectStore('lessons').clear(), tx.objectStore('sessions').clear(), tx.objectStore('riffs').clear(),
    tx.objectStore('settings').put(s.settings, 'main'),
    ...s.skills.map((x) => tx.objectStore('skills').put(x)),
    ...s.lessons.map((x) => tx.objectStore('lessons').put(x)),
    ...s.sessions.map((x) => tx.objectStore('sessions').put(x)),
    ...s.riffs.map((x) => tx.objectStore('riffs').put(x)),
    tx.done,
  ]);
});
