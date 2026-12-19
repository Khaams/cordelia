import { easiestPosition, midiAt, parseNote, type Position, type StringNumber } from './theory.ts';

export interface TabNote extends Position { beat: number; duration: number; midi: number }
export interface Score {
  id: string; title: string; credit: string; bpm: number; beatsPerBar: number;
  notes: TabNote[]; totalBeats: number;
}
export interface ScoreSource { id: string; title: string; credit: string; bpm: number; beatsPerBar?: number; tab: string }

/**
 * Notation compacte : `corde/case:durée` (ex. `2/1:0.5`), nom de note (`C4:2`, doigté le plus simple)
 * ou silence (`-:1`). La durée, en temps, vaut la précédente si elle est omise. `|` ferme une mesure
 * et vérifie qu'elle est complète : une faute de frappe échoue au chargement et dans les tests.
 */
export function parseScore(src: ScoreSource): Score {
  const beatsPerBar = src.beatsPerBar ?? 4;
  const notes: TabNote[] = [];
  let beat = 0, duration = 1, bar = 1;
  const closeBar = (): void => {
    if (Math.abs(beat - bar * beatsPerBar) > 1e-6) throw new Error(`${src.id}, mesure ${bar} : ${beat - (bar - 1) * beatsPerBar} temps au lieu de ${beatsPerBar}`);
    bar++;
  };
  for (const token of src.tab.trim().split(/\s+/)) {
    if (token === '|') { closeBar(); continue; }
    const [what, length] = token.split(':') as [string, string | undefined];
    if (length !== undefined) duration = Number(length);
    if (!(duration > 0)) throw new Error(`${src.id} : durée invalide dans « ${token} »`);
    if (what !== '-') {
      const m = /^([1-6])\/(\d{1,2})$/.exec(what);
      const p: Position = m ? { string: Number(m[1]) as StringNumber, fret: Number(m[2]) } : easiestPosition(parseNote(what));
      notes.push({ ...p, beat, duration, midi: midiAt(p) });
    }
    beat += duration;
  }
  if (beat > (bar - 1) * beatsPerBar + 1e-6) closeBar();
  return { id: src.id, title: src.title, credit: src.credit, bpm: src.bpm, beatsPerBar, notes, totalBeats: beat };
}

/** Extrait une boucle de mesures (bornes incluses, à partir de 0), recalée au temps 0. */
export function sliceBars(score: Score, from: number, to: number): Score {
  const a = from * score.beatsPerBar, b = (to + 1) * score.beatsPerBar;
  return {
    ...score,
    notes: score.notes.filter((n) => n.beat >= a && n.beat < b).map((n) => ({ ...n, beat: n.beat - a })),
    totalBeats: Math.min(b, score.totalBeats) - a,
  };
}
export const barCount = (s: Score): number => Math.ceil(s.totalBeats / s.beatsPerBar - 1e-6);
