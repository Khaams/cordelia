import { DEFAULT_SETTINGS, type Riff, type Settings, type Snapshot } from './db.ts';
import type { Skill } from '../practice/adaptive.ts';
import type { LessonProgress, SessionRecord } from '../practice/progress.ts';

const FORMAT = 'cordelia-backup';
const VERSION = 1;

export function serialize(s: Snapshot, now: number): string {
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

/** Valide entièrement une sauvegarde avant toute écriture. Lève une erreur lisible si elle est abîmée. */
export function parseBackup(text: string): Snapshot {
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
    };
    const skills = list(raw.skills, 'compétences').map((x): Skill => ({
      id: str(x.id), mastery: num(x.mastery, 0, 1), attempts: num(x.attempts, 0), correct: num(x.correct, 0), ms: num(x.ms, 0), interval: num(x.interval, 0), lastSeen: num(x.lastSeen, 0),
    }));
    const lessons = list(raw.lessons, 'leçons').map((x): LessonProgress => ({
      id: str(x.id), stars: num(x.stars, 0, 3), best: num(x.best, 0, 1), plays: num(x.plays, 0), completedAt: num(x.completedAt, 0),
    }));
    const sessions = list(raw.sessions, 'séances').map((x): SessionRecord => ({
      ...(x.id === undefined ? {} : { id: num(x.id, 1) }),
      ts: num(x.ts, 0), kind: str(x.kind), lessonId: x.lessonId === null ? null : str(x.lessonId), accuracy: num(x.accuracy, 0, 1),
      stars: num(x.stars, 0, 3), durationMs: num(x.durationMs, 0), notes: num(x.notes, 0),
      ...(isObj(x.timing) ? { timing: { meanMs: num(x.timing.meanMs), spreadMs: num(x.timing.spreadMs, 0) } } : {}),
    }));
    const riffs = list(raw.riffs, 'riffs').map((x): Riff => ({
      ...(x.id === undefined ? {} : { id: num(x.id, 1) }),
      ts: num(x.ts, 0), name: str(x.name), bpm: num(x.bpm, 20, 400),
      notes: list(x.notes, 'notes').map((n) => ({ t: num(n.t, 0), midi: num(n.midi, 0, 127) })),
    }));
    return { settings, skills, lessons, sessions, riffs };
  } catch (e) {
    throw new Error(`Sauvegarde abîmée (${e instanceof Error ? e.message : 'contenu invalide'}). Tes données actuelles n'ont pas été modifiées.`);
  }
}

/** Feuille de partage d'iPadOS si possible (« Enregistrer dans Fichiers »), sinon téléchargement. */
export async function shareBackup(text: string, now: number): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([text], `cordelia-${new Date(now).toISOString().slice(0, 10)}.json`, { type: 'application/json' });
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
