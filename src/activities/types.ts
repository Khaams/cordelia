import type { TimingSummary } from '../practice/evaluators.ts';
import type { SessionRecord } from '../practice/progress.ts';
export interface Outcome {
  accuracy: number;
  notes: number;
  timing?: TimingSummary | null;
  /** Mesure à retravailler, proposée en boucle à la fin. */
  weakBar?: { bar: number; accuracy: number } | null;
  /** Phrase de bilan propre à l'activité. */
  summary?: string;
  errors?: SessionRecord['errors'];
  /** Activité de création : menée à bien, jamais notée. */
  creative?: boolean;
}
/** Avancement communiqué en cours d'exercice : il permet de le reprendre après une interruption. */
export interface ProgressPoint { done: number; total: number; correct: number; /** Essais que le son ne permettait pas de juger. */ unclear: number; state?: unknown }
export interface ActivityProps {
  onDone: (o: Outcome) => void;
  onProgress?: (p: ProgressPoint) => void;
  /** Point de reprise d'un exercice interrompu. */
  resume?: ProgressPoint | null;
  /** Leçon ou morceau, consigné dans le journal. */
  exercise?: string;
}
export const positionSkill = (string: number, fret: number): string => `pos:${string}:${fret}`;
/** Nommer un intervalle et entendre le sens d'un mouvement sont deux compétences distinctes. */
export const directionSkill = (semitones: number): string => `dir:${semitones}`;
export const intervalSkill = (semitones: number): string => `int:${semitones}`;
/** Retenir une phrase entendue, selon sa longueur. */
export const memorySkill = (length: number): string => `mem:${length}`;
/** Enchaîner un morceau entier, à son rythme ou au tempo. */
export const pieceSkill = (score: string, mode: 'wait' | 'tempo'): string => `piece:${score}:${mode}`;
export const chordSkill = (id: string): string => `chord:${id}`;
