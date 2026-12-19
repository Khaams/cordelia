import { DEFAULT_SETTINGS, type FullSnapshot, type Paused, type Riff, type Settings } from './db.ts';
import type { Validity } from '../audio/dsp/types.ts';
import { migrateSkill, type Skill } from '../practice/adaptive.ts';
import type { Assistance, AttemptRecord, Context, ErrorKind, Result } from '../practice/attempts.ts';
import type { LessonProgress, SessionRecord } from '../practice/progress.ts';

const FORMAT = 'cordelia-backup';
/** Version 2 : journal des tentatives, aide et autonomie séparées, exercices interrompus. Les fichiers de version 1 restent lisibles. */
const VERSION = 2;

export function serialize(s: FullSnapshot, now: number): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, exportedAt: new Date(now).toISOString(), ...s });
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, min = -Infinity, max = Infinity): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new Error('valeur numérique invalide');
  return v;
};
const str = (v: unknown, max = 120): string => {
  if (typeof v !== 'string' || v.length > max) throw new Error('texte invalide');
  return v;
};
const list = (v: unknown, what: string): Obj[] => {
  if (!Array.isArray(v) || v.length > 100_000 || !v.every(isObj)) throw new Error(`section « ${what} » invalide`);
  return v;
};

const strings = (v: unknown): string[] => {
  if (!Array.isArray(v) || v.length > 200) throw new Error('liste de textes invalide');
  return v.map((x) => str(x));
};
const oneOf = <T extends string>(v: unknown, values: readonly T[]): T => {
  if (!values.includes(v as T)) throw new Error('valeur inconnue');
  return v as T;
};
/** Champ facultatif : absent du résultat s'il est absent du fichier. */
const maybe = <K extends string, T>(key: K, v: unknown, read: (v: unknown) => T): { [P in K]?: T } => (v === undefined || v === null ? {} : { [key]: read(v) } as { [P in K]?: T });

const CONTEXTS: readonly Context[] = ['acquisition', 'pratique', 'rappel', 'retention', 'transfert', 'performance', 'exploration'];
const ASSISTANCE: readonly Assistance[] = ['aucune', 'guide', 'indice'];
const RESULTS: readonly Result[] = ['reussi', 'echoue', 'non-evaluable'];
const ERRORS: readonly ErrorKind[] = ['octave', 'case-voisine', 'autre-note', 'omission', 'insertion', 'substitution', 'memoire', 'direction', 'intervalle', 'corde-ratee'];
const VALIDITIES: readonly Validity[] = ['valid', 'uncertain', 'contaminated', 'non-instrumental', 'silence'];

function readAttempt(x: Obj): AttemptRecord {
  const a = isObj(x.acoustic) ? x.acoustic : null;
  return {
    ...maybe('id', x.id, (v) => num(v, 1)),
    v: 1, ts: num(x.ts, 0), session: str(x.session), activity: str(x.activity),
    ...maybe('exercise', x.exercise, (v) => str(v)),
    skills: strings(x.skills), evaluated: strings(x.evaluated),
    assistance: oneOf(x.assistance, ASSISTANCE), result: oneOf(x.result, RESULTS), context: oneOf(x.context, CONTEXTS), repetition: num(x.repetition, 1),
    ...maybe('error', x.error, (v) => oneOf(v, ERRORS)),
    ...maybe('responseMs', x.responseMs, (v) => num(v, 0)), ...maybe('target', x.target, (v) => num(v, 0, 127)), ...maybe('heard', x.heard, (v) => num(v, 0, 127)),
    ...maybe('cents', x.cents, (v) => num(v)), ...maybe('rhythmMs', x.rhythmMs, (v) => num(v)), ...maybe('bpm', x.bpm, (v) => num(v, 1, 600)), ...maybe('difficulty', x.difficulty, (v) => num(v)),
    ...(a ? { acoustic: {
      validity: oneOf(a.validity, VALIDITIES), ignored: num(a.ignored, 0),
      ...maybe('guitar', a.guitar, (v) => num(v, 0, 1)), ...maybe('speech', a.speech, (v) => num(v, 0, 1)), ...maybe('snrDb', a.snrDb, (v) => num(v)),
    } } : {}),
  };
}

/** Valide entièrement une sauvegarde avant toute écriture. Lève une erreur lisible si elle est abîmée. */
export function parseBackup(text: string): FullSnapshot {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error("Ce fichier n'est pas une sauvegarde Cordelia lisible."); }
  if (!isObj(raw) || raw.format !== FORMAT) throw new Error("Ce fichier n'est pas une sauvegarde Cordelia.");
  if (num(raw.version) > VERSION) throw new Error("Cette sauvegarde vient d'une version plus récente de l'application. Mets-la à jour, puis réessaie.");
  try {
    const s = isObj(raw.settings) ? raw.settings : {};
    const tempo: Record<string, number> = {};
    if (isObj(s.tempo)) for (const [k, v] of Object.entries(s.tempo)) tempo[str(k)] = num(v, 0.3, 2);
    const settings: Settings = {
      notation: s.notation === 'en' ? 'en' : 'fr',
      a4: num(s.a4 ?? 440, 400, 480),
      roundTrip: s.roundTrip === null || s.roundTrip === undefined ? null : num(s.roundTrip, 0, 1),
      clickVolume: num(s.clickVolume ?? DEFAULT_SETTINGS.clickVolume, 0, 1),
      dailyGoal: num(s.dailyGoal ?? DEFAULT_SETTINGS.dailyGoal, 1, 240),
      onboarded: s.onboarded === true,
      lastBackup: num(s.lastBackup ?? 0, 0),
      wakeLock: s.wakeLock !== false,
      tempo,
      sensitivity: oneOf(s.sensitivity ?? DEFAULT_SETTINGS.sensitivity, ['souple', 'equilibre', 'strict']),
    };
    const first = raw.version === 1;
    const skills = list(raw.skills, 'compétences').map((x): Skill => {
      const base = { id: str(x.id), mastery: num(x.mastery, 0, 1), attempts: num(x.attempts, 0), correct: num(x.correct, 0), ms: num(x.ms, 0), interval: num(x.interval, 0), lastSeen: num(x.lastSeen, 0) };
      if (first) return migrateSkill(base);
      return {
        ...base, guided: num(x.guided, 0, 1), helped: num(x.helped, 0), lastSolo: num(x.lastSolo, 0), days: num(x.days, 0), retained: num(x.retained, 0), activities: strings(x.activities),
        ...(isObj(x.v1) ? { v1: { mastery: num(x.v1.mastery, 0, 1), attempts: num(x.v1.attempts, 0), correct: num(x.v1.correct, 0) } } : {}),
      };
    });
    const lessons = list(raw.lessons, 'leçons').map((x): LessonProgress => ({
      id: str(x.id), stars: num(x.stars, 0, 3), best: num(x.best, 0, 1), plays: num(x.plays, 0), completedAt: num(x.completedAt, 0),
    }));
    const sessions = list(raw.sessions, 'séances').map((x): SessionRecord => ({
      ...(x.id === undefined ? {} : { id: num(x.id, 1) }),
      ts: num(x.ts, 0), kind: str(x.kind), lessonId: x.lessonId === null ? null : str(x.lessonId), accuracy: num(x.accuracy, 0, 1),
      stars: num(x.stars, 0, 3), durationMs: num(x.durationMs, 0), notes: num(x.notes, 0),
      completed: first || x.completed !== false,
      ...maybe('session', x.session, (v) => str(v)),
      ...(isObj(x.errors) ? { errors: { insertions: num(x.errors.insertions, 0), omissions: num(x.errors.omissions, 0), substitutions: num(x.errors.substitutions, 0), unclear: num(x.errors.unclear, 0) } } : {}),
      ...(isObj(x.timing) ? { timing: { meanMs: num(x.timing.meanMs), spreadMs: num(x.timing.spreadMs, 0) } } : {}),
    }));
    const riffs = list(raw.riffs, 'riffs').map((x): Riff => ({
      ...(x.id === undefined ? {} : { id: num(x.id, 1) }),
      ts: num(x.ts, 0), name: str(x.name), bpm: num(x.bpm, 20, 400),
      notes: list(x.notes, 'notes').map((n) => ({ t: num(n.t, 0), midi: num(n.midi, 0, 127) })),
    }));
    const attempts = first ? [] : list(raw.attempts, 'tentatives').map(readAttempt);
    const paused = first ? [] : list(raw.paused, 'exercices interrompus').filter((x) => isObj(x.request) && typeof x.request.title === 'string' && isObj(x.request.activity) && isObj(x.state)).map((x): Paused => ({
      key: str(x.key), ts: num(x.ts, 0), session: str(x.session), startedAt: num(x.startedAt, 0), elapsedMs: num(x.elapsedMs, 0), request: x.request, done: num(x.done, 0), total: num(x.total, 0), state: x.state,
    }));
    return { settings, skills, lessons, sessions, riffs, attempts, paused };
  } catch (e) {
    throw new Error(`Sauvegarde abîmée (${e instanceof Error ? e.message : 'contenu invalide'}). Tes données actuelles n'ont pas été modifiées.`);
  }
}

/** Feuille de partage d'iPadOS si possible (« Enregistrer dans Fichiers »), sinon téléchargement. */
export async function shareFile(text: string, name: string, type: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return 'downloaded';
}
const day = (now: number): string => new Date(now).toISOString().slice(0, 10);
export const shareBackup = (text: string, now: number): ReturnType<typeof shareFile> => shareFile(text, `cordelia-${day(now)}.json`, 'application/json');
export const shareJournal = (csv: string, now: number): ReturnType<typeof shareFile> => shareFile(csv, `cordelia-journal-${day(now)}.csv`, 'text/csv');
