export type Notation = 'fr' | 'en';
const FR = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
const EN = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export const pitchClass = (midi: number): number => ((Math.round(midi) % 12) + 12) % 12;
export const noteName = (midi: number, notation: Notation = 'fr'): string => (notation === 'fr' ? FR : EN)[pitchClass(midi)]!;
/** Octave en notation scientifique (la 440 = 4). */
export const octaveOf = (midi: number): number => Math.floor(Math.round(midi) / 12) - 1;
export const fullName = (midi: number, notation: Notation = 'fr'): string => `${noteName(midi, notation)}${octaveOf(midi)}`;

export function parseNote(name: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`note illisible : ${name}`);
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1] as 'C']!;
  return base + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (Number(m[3]) + 1);
}

/** Cordes numérotées comme en tablature : 1 = mi aigu, 6 = mi grave. */
export type StringNumber = 1 | 2 | 3 | 4 | 5 | 6;
export interface Position { string: StringNumber; fret: number }
export const STANDARD_TUNING: Readonly<Record<StringNumber, number>> = { 1: 64, 2: 59, 3: 55, 4: 50, 5: 45, 6: 40 };
export const STRINGS: readonly StringNumber[] = [1, 2, 3, 4, 5, 6];
export const ORDINAL: Readonly<Record<StringNumber, string>> = { 1: '1re', 2: '2e', 3: '3e', 4: '4e', 5: '5e', 6: '6e' };

export const midiAt = (p: Position): number => STANDARD_TUNING[p.string] + p.fret;
export const samePosition = (a: Position, b: Position): boolean => a.string === b.string && a.fret === b.fret;

export function positionsOf(midi: number, maxFret = 12): Position[] {
  return STRINGS.map((string) => ({ string, fret: midi - STANDARD_TUNING[string] })).filter((p) => p.fret >= 0 && p.fret <= maxFret);
}

/** Doigté le plus simple : la case la plus basse, donc la corde la plus aiguë possible. */
export function easiestPosition(midi: number): Position {
  const p = positionsOf(midi, 24).sort((a, b) => a.fret - b.fret)[0];
  if (!p) throw new Error(`note ${midi} hors du manche`);
  return p;
}

export const SCALES = {
  'pentatonique mineure': [0, 3, 5, 7, 10],
  'pentatonique majeure': [0, 2, 4, 7, 9],
  blues: [0, 3, 5, 6, 7, 10],
  majeure: [0, 2, 4, 5, 7, 9, 11],
  'mineure naturelle': [0, 2, 3, 5, 7, 8, 10],
} as const;
export type ScaleName = keyof typeof SCALES;
export const inScale = (midi: number, root: number, scale: ScaleName): boolean =>
  (SCALES[scale] as readonly number[]).includes(pitchClass(midi - root));

export const INTERVALS: ReadonlyArray<{ semitones: number; name: string }> = [
  { semitones: 0, name: 'Unisson' }, { semitones: 1, name: 'Seconde mineure' }, { semitones: 2, name: 'Seconde majeure' },
  { semitones: 3, name: 'Tierce mineure' }, { semitones: 4, name: 'Tierce majeure' }, { semitones: 5, name: 'Quarte juste' },
  { semitones: 6, name: 'Triton' }, { semitones: 7, name: 'Quinte juste' }, { semitones: 8, name: 'Sixte mineure' },
  { semitones: 9, name: 'Sixte majeure' }, { semitones: 10, name: 'Septième mineure' }, { semitones: 11, name: 'Septième majeure' },
  { semitones: 12, name: 'Octave' },
];
export const intervalName = (semitones: number): string => INTERVALS.find((i) => i.semitones === semitones)?.name ?? `${semitones} demi-tons`;

/** Diagrammes : index 0 = 6e corde. null = corde étouffée. */
export interface ChordShape { id: string; fr: string; en: string; frets: ReadonlyArray<number | null>; fingers: ReadonlyArray<number | null> }
const chord = (id: string, fr: string, en: string, frets: string, fingers: string): ChordShape => ({
  id, fr, en,
  frets: [...frets].map((c) => (c === 'x' ? null : Number(c))),
  fingers: [...fingers].map((c) => (c === '-' ? null : Number(c))),
});
export const CHORDS: readonly ChordShape[] = [
  chord('Em', 'Mi mineur', 'Em', '022000', '-23---'),
  chord('Am', 'La mineur', 'Am', 'x02210', '--231-'),
  chord('C', 'Do majeur', 'C', 'x32010', '-32-1-'),
  chord('G', 'Sol majeur', 'G', '320003', '21---3'),
  chord('D', 'Ré majeur', 'D', 'xx0232', '---132'),
  chord('E', 'Mi majeur', 'E', '022100', '-231--'),
  chord('A', 'La majeur', 'A', 'x02220', '--123-'),
  chord('Dm', 'Ré mineur', 'Dm', 'xx0231', '---231'),
];
export const chordById = (id: string): ChordShape => {
  const c = CHORDS.find((x) => x.id === id);
  if (!c) throw new Error(`accord inconnu : ${id}`);
  return c;
};
/** Cordes sonnantes d'un accord, de la plus grave à la plus aiguë. */
export const chordPositions = (c: ChordShape): Position[] =>
  c.frets.flatMap((fret, i) => (fret === null ? [] : [{ string: (6 - i) as StringNumber, fret }]));
