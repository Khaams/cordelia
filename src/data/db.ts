import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Sensitivity } from '../audio/dsp/validator.ts';
import { migrateSkill, type Skill } from '../practice/adaptive.ts';
import type { AttemptRecord } from '../practice/attempts.ts';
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
  /** Exigence de la validation acoustique : `strict` dans un lieu bruyant, `souple` si des notes jouées sont ignorées. */
  sensitivity: Sensitivity;
}
export const DEFAULT_SETTINGS: Settings = {
  notation: 'fr', a4: 440, roundTrip: null, clickVolume: 0.8, dailyGoal: 10, onboarded: false, lastBackup: 0, wakeLock: true, tempo: {}, sensitivity: 'equilibre',
};

/** Exercice interrompu : de quoi le reprendre là où il en était. */
export interface Paused {
  key: string;
  ts: number;
  session: string;
  startedAt: number;
  /** Temps déjà joué (ms), hors pause. */
  elapsedMs: number;
  /** Demande d'exercice, telle que l'écran l'a lancée. */
  request: unknown;
  done: number;
  total: number;
  /** État propre à l'activité. */
  state: unknown;
}

interface Schema extends DBSchema {
  settings: { key: string; value: unknown };
  skills: { key: string; value: Skill };
  lessons: { key: string; value: LessonProgress };
  sessions: { key: number; value: SessionRecord; indexes: { ts: number } };
  riffs: { key: number; value: Riff };
  attempts: { key: number; value: AttemptRecord; indexes: { ts: number; session: string; evaluated: string } };
  paused: { key: string; value: Paused };
  /** Copie des données telles qu'elles étaient avant une migration. */
  archive: { key: string; value: unknown };
}
export const DB_VERSION = 2;
let opening: Promise<IDBPDatabase<Schema>> | null = null;

export function db(): Promise<IDBPDatabase<Schema>> {
  opening ??= openDB<Schema>('cordelia', DB_VERSION, {
    async upgrade(d, from, _, tx) {
      if (from < 1) {
        d.createObjectStore('settings');
        d.createObjectStore('skills', { keyPath: 'id' });
        d.createObjectStore('lessons', { keyPath: 'id' });
        d.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true }).createIndex('ts', 'ts');
        d.createObjectStore('riffs', { keyPath: 'id', autoIncrement: true });
      }
      if (from < 2) {
        const attempts = d.createObjectStore('attempts', { keyPath: 'id', autoIncrement: true });
        attempts.createIndex('ts', 'ts');
        attempts.createIndex('session', 'session');
        attempts.createIndex('evaluated', 'evaluated', { multiEntry: true });
        d.createObjectStore('paused', { keyPath: 'key' });
        d.createObjectStore('archive');
      }
      if (from === 1) {
        // Tout se passe dans la transaction de mise à niveau : si une étape échoue, la base reste en version 1, intacte.
        const [skills, lessons, sessions, riffs, settings] = await Promise.all([
          tx.objectStore('skills').getAll(), tx.objectStore('lessons').getAll(), tx.objectStore('sessions').getAll(), tx.objectStore('riffs').getAll(), tx.objectStore('settings').get('main'),
        ]);
        await tx.objectStore('archive').put({ ts: Date.now(), settings, skills, lessons, sessions, riffs }, 'v1');
        for (const s of skills) await tx.objectStore('skills').put(migrateSkill(s));
        for (const s of sessions) await tx.objectStore('sessions').put({ ...s, completed: true });
      }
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

/** Données gardées en mémoire pendant l'utilisation. Le journal des tentatives reste en base : il peut être long. */
export interface Snapshot { settings: Settings; skills: Skill[]; lessons: LessonProgress[]; sessions: SessionRecord[]; riffs: Riff[]; paused: Paused[] }
/** Sauvegarde complète : l'instantané et le journal. */
export interface FullSnapshot extends Snapshot { attempts: AttemptRecord[] }

export const loadAll = (): Promise<Snapshot> => withDb(async (d) => {
  const [settings, skills, lessons, sessions, riffs, paused] = await Promise.all([
    d.get('settings', 'main'), d.getAll('skills'), d.getAll('lessons'), d.getAllFromIndex('sessions', 'ts'), d.getAll('riffs'), d.getAll('paused'),
  ]);
  return { settings: { ...DEFAULT_SETTINGS, ...(settings as Partial<Settings> | undefined) }, skills, lessons, sessions, riffs, paused };
});

const STORES = ['settings', 'skills', 'lessons', 'sessions', 'riffs', 'attempts', 'paused'] as const;
/** Remplace tout en une seule transaction : un échec laisse les données d'origine intactes. */
export const replaceAll = (s: FullSnapshot): Promise<void> => withDb(async (d) => {
  const tx = d.transaction(STORES, 'readwrite');
  await Promise.all([
    ...STORES.filter((n) => n !== 'settings').map((n) => tx.objectStore(n).clear()),
    tx.objectStore('settings').put(s.settings, 'main'),
    ...s.skills.map((x) => tx.objectStore('skills').put(x)),
    ...s.lessons.map((x) => tx.objectStore('lessons').put(x)),
    ...s.sessions.map((x) => tx.objectStore('sessions').put(x)),
    ...s.riffs.map((x) => tx.objectStore('riffs').put(x)),
    ...s.attempts.map((x) => tx.objectStore('attempts').put(x)),
    ...s.paused.map((x) => tx.objectStore('paused').put(x)),
    tx.done,
  ]);
});
/** Efface toutes les données personnelles, copie d'avant migration comprise. */
export const eraseAll = (): Promise<void> => withDb(async (d) => {
  const every = [...STORES, 'archive'] as const, tx = d.transaction(every, 'readwrite');
  await Promise.all(every.map((n) => tx.objectStore(n).clear()));
  await tx.done;
});
