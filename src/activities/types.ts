import type { TimingSummary } from '../practice/evaluators.ts';
export interface Outcome {
  accuracy: number;
  notes: number;
  timing?: TimingSummary | null;
  /** Mesure à retravailler, proposée en boucle à la fin. */
  weakBar?: { bar: number; accuracy: number } | null;
  /** Phrase de bilan propre à l'activité. */
  summary?: string;
}
export interface ActivityProps { onDone: (o: Outcome) => void }
export const positionSkill = (string: number, fret: number): string => `pos:${string}:${fret}`;
export const intervalSkill = (semitones: number): string => `int:${semitones}`;
export const chordSkill = (id: string): string => `chord:${id}`;
