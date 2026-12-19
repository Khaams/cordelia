import { scoreById } from '../data/scores.ts';
import { chordById, intervalName, midiAt, noteName, type Notation, type StringNumber } from '../music/theory.ts';

/** Nom lisible d'une compétence. */
export function describeSkill(id: string, notation: Notation): string {
  const [kind, a = '', b = ''] = id.split(':');
  switch (kind) {
    case 'pos': return `${noteName(midiAt({ string: Number(a) as StringNumber, fret: Number(b) }), notation)}, corde ${a}, ${Number(b) ? `case ${b}` : 'à vide'}`;
    case 'int': return `Reconnaître : ${intervalName(Number(a)).toLowerCase()}`;
    case 'dir': return `Sens d’un saut de ${intervalName(Number(a)).toLowerCase()}`;
    case 'mem': return `Rejouer ${a} notes de mémoire`;
    case 'piece': return `${scoreTitle(a)}, ${b === 'tempo' ? 'au tempo' : 'à ton rythme'}`;
    case 'chord': return `Accord de ${notation === 'fr' ? chordById(a).fr : chordById(a).en}`;
    default: return id;
  }
}
const scoreTitle = (id: string): string => { try { return scoreById(id).title; } catch { return id; } };
