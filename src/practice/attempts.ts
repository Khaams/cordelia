import type { Validity } from '../audio/dsp/types.ts';

/**
 * Aide reçue pendant la tentative.
 * - `aucune` : rappel autonome, la seule preuve d'autonomie ;
 * - `guide` : la position est écrite (tablature, diagramme) ;
 * - `indice` : la réponse a été montrée, après un délai ou une erreur.
 */
export type Assistance = 'aucune' | 'guide' | 'indice';
export type Context = 'acquisition' | 'pratique' | 'rappel' | 'retention' | 'transfert' | 'performance' | 'exploration';
/** `non-evaluable` : le son était trop douteux pour conclure. Ce n'est ni une réussite ni une erreur. */
export type Result = 'reussi' | 'echoue' | 'non-evaluable';
export type ErrorKind = 'octave' | 'case-voisine' | 'autre-note' | 'omission' | 'insertion' | 'substitution' | 'memoire' | 'direction' | 'intervalle' | 'corde-ratee';

export interface AcousticSummary {
  validity: Validity;
  /** Scores de la validation acoustique, non calibrés. */
  guitar?: number;
  speech?: number;
  snrDb?: number;
  /** Sons entendus et laissés de côté pendant la tentative. */
  ignored: number;
}

/** Ce qu'une activité déclare. Le contexte, la séance et l'heure sont ajoutés à l'enregistrement. */
export interface Attempt {
  activity: string;
  exercise?: string;
  /** Compétences sollicitées. */
  skills: string[];
  /** Compétences que cette tentative permet réellement de juger : un sous-ensemble, parfois vide. */
  evaluated: string[];
  assistance: Assistance;
  result: Result;
  error?: ErrorKind;
  /** Temps de réponse (ms), absent s'il n'a pas de sens (jeu au tempo). */
  responseMs?: number;
  target?: number;
  heard?: number;
  cents?: number;
  /** Écart au temps théorique (ms, négatif = en avance), seulement si la latence est mesurée. */
  rhythmMs?: number;
  bpm?: number;
  difficulty?: number;
  performance?: boolean;
  exploration?: boolean;
  acoustic?: AcousticSummary;
}
export interface AttemptRecord extends Omit<Attempt, 'performance' | 'exploration'> {
  id?: number;
  v: 1;
  ts: number;
  session: string;
  context: Context;
  /** Rang de cette tentative sur la même compétence dans la séance (1 = première). */
  repetition: number;
}

const DAY = 86_400_000;
/** Une nuit sépare la mémoire immédiate de la rétention. */
export const RETENTION_DELAY = 0.75 * DAY;

export interface Seen { lastSeen: number; guided: number; activities: readonly string[] }
export function contextOf(a: Attempt, skill: Seen | undefined, now: number): Context {
  if (a.exploration) return 'exploration';
  if (a.performance) return 'performance';
  if (a.assistance !== 'aucune') return !skill || skill.guided < 0.7 ? 'acquisition' : 'pratique';
  if (skill?.lastSeen && now - skill.lastSeen >= RETENTION_DELAY) return 'retention';
  if (skill?.activities.length && !skill.activities.includes(a.activity)) return 'transfert';
  return 'rappel';
}

/** Nature d'une fausse note par rapport à la note demandée. */
export function errorKind(target: number, heard: number): ErrorKind {
  const d = Math.abs(heard - target);
  return d > 0 && d % 12 === 0 ? 'octave' : d <= 2 ? 'case-voisine' : 'autre-note';
}

const COLUMNS = ['ts', 'date', 'session', 'activity', 'exercise', 'context', 'assistance', 'result', 'error', 'skills', 'evaluated', 'repetition', 'responseMs', 'target', 'heard', 'cents', 'rhythmMs', 'bpm', 'difficulty', 'validity', 'guitar', 'speech', 'snrDb', 'ignored'] as const;
/** Tableur : une ligne par tentative. Les cellules qui ressembleraient à une formule sont neutralisées. */
export function toCsv(records: readonly AttemptRecord[]): string {
  const cell = (v: unknown): string => {
    let s = v === undefined || v === null ? '' : Array.isArray(v) ? v.join(' ') : String(v);
    if (/^[=+@\t\r]|^-(?!\d)/.test(s)) s = `'${s}`;
    return /[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const rows = records.map((r) => {
    const flat: Record<string, unknown> = { ...r, ...r.acoustic, date: new Date(r.ts).toISOString() };
    return COLUMNS.map((c) => cell(flat[c])).join(';');
  });
  return `\uFEFF${[COLUMNS.join(';'), ...rows].join('\r\n')}\r\n`;
}
