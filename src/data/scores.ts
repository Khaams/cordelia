import { parseScore, type Score, type ScoreSource } from '../music/tab.ts';

const ORIGINAL = 'Exercice original Cordelia';
const TRAD = (who: string): string => `${who}, domaine public`;

const SOURCES: ScoreSource[] = [
  { id: 'pulse', title: 'Le pouls', credit: ORIGINAL, bpm: 60, tab: '1/0:1 1/0 1/0 1/0 | 2/0 2/0 2/0 2/0 | 3/0 3/0 3/0 3/0 | 1/0:2 1/0:2' },
  { id: 'echelle', title: "L'échelle à six barreaux", credit: ORIGINAL, bpm: 60, tab: '6/0:1 5/0 4/0 3/0 | 2/0:2 1/0:2 | 1/0:1 2/0 3/0 4/0 | 5/0:2 6/0:2' },
  { id: 'trois-marches', title: 'Trois marches', credit: ORIGINAL, bpm: 66, tab: '1/0:1 1/1 1/3 1/1 | 1/0:2 1/3:2 | 1/3:1 1/1 1/0 1/1 | 1/0:4' },
  { id: 'balancoire', title: 'La balançoire', credit: ORIGINAL, bpm: 72, tab: '2/0:1 2/1 2/3 2/1 | 2/3:2 1/0:2 | 1/0:1 2/3 2/1 2/0 | 2/1:4' },
  { id: 'ode', title: 'Ode à la joie', credit: TRAD('L. van Beethoven, 1824'), bpm: 76,
    tab: 'E4:1 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | E4:1.5 D4:0.5 D4:2 | E4:1 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4:1.5 C4:0.5 C4:2' },
  { id: 'clair-lune', title: 'Au clair de la lune', credit: TRAD('Chanson française, XVIIIe siècle'), bpm: 80,
    tab: 'C4:1 C4 C4 D4 | E4:2 D4 | C4:1 E4 D4 D4 | C4:4 | D4:1 D4 D4 D4 | A3:2 A3 | D4:1 C4 B3 A3 | G3:4 | C4:1 C4 C4 D4 | E4:2 D4 | C4:1 E4 D4 D4 | C4:4' },
  { id: 'frere-jacques', title: 'Frère Jacques', credit: TRAD('Canon français, XVIIIe siècle'), bpm: 88,
    tab: 'G3:1 A3 B3 G3 | G3 A3 B3 G3 | B3 C4 D4:2 | B3:1 C4 D4:2 | D4:0.5 E4 D4 C4 B3:1 G3 | D4:0.5 E4 D4 C4 B3:1 G3 | G3 D3 G3:2 | G3:1 D3 G3:2' },
  { id: 'maman', title: 'Ah ! vous dirai-je, maman', credit: TRAD('Mélodie française, 1761'), bpm: 84,
    tab: 'G3:1 G3 D4 D4 | E4 E4 D4:2 | C4:1 C4 B3 B3 | A3 A3 G3:2 | D4:1 D4 C4 C4 | B3 B3 A3:2 | D4:1 D4 C4 C4 | B3 B3 A3:2 | G3:1 G3 D4 D4 | E4 E4 D4:2 | C4:1 C4 B3 B3 | A3 A3 G3:2' },
  { id: 'cave', title: 'Descente à la cave', credit: ORIGINAL, bpm: 70, tab: '4/0:1 4/2 4/3 4/2 | 5/3:2 5/2:2 | 5/0:1 5/2 5/3 5/2 | 6/3:2 6/1:2 | 6/0:4' },
  { id: 'gamme-do', title: 'La gamme de do, aller-retour', credit: ORIGINAL, bpm: 72,
    tab: '5/3:1 4/0 4/2 4/3 | 3/0 3/2 2/0 2/1 | 2/1 2/0 3/2 3/0 | 4/3 4/2 4/0 5/3' },
  { id: 'croches', title: 'Marche et course', credit: ORIGINAL, bpm: 66,
    tab: '3/0:1 3/0 3/0:0.5 3/0 3/0:1 | 2/0:1 2/0 2/0:0.5 2/0 2/0:1 | 3/0:0.5 3/2 2/0 2/1 2/3:1 2/0 | 3/0:4' },
  { id: 'araignee', title: "L'araignée", credit: ORIGINAL, bpm: 66,
    tab: '6/1:0.5 6/2 6/3 6/4 5/1 5/2 5/3 5/4 | 4/1 4/2 4/3 4/4 3/1 3/2 3/3 3/4 | 2/1 2/2 2/3 2/4 1/1 1/2 1/3 1/4 | 1/4:1 1/3 1/2 1/1' },
  { id: 'saints', title: 'When the Saints Go Marching In', credit: TRAD('Gospel traditionnel'), bpm: 96,
    tab: '-:1 C4 E4 F4 | G4:4 | -:1 C4 E4 F4 | G4:4 | -:1 C4 E4 F4 | G4:2 E4 | C4 E4 | D4:4 | -:1 E4 E4 D4 | C4:3 C4:1 | E4:2 G4 | G4:1 F4:3 | -:2 E4:1 F4 | G4:2 E4 | C4 D4 | C4:4' },
  { id: 'penta-mi', title: 'Pentatonique de mi, en montant', credit: ORIGINAL, bpm: 72,
    tab: '6/0:1 6/3 5/0 5/2 | 4/0 4/2 3/0 3/2 | 2/0 2/3 1/0 1/3 | 1/3 1/0 2/3 2/0 | 3/2 3/0 4/2 4/0 | 5/2 5/0 6/3 6/0' },
  { id: 'rame-nuit', title: 'Rame de nuit', credit: 'Riff original Cordelia', bpm: 84,
    tab: '6/0:0.5 6/0 6/3 6/0 5/0 5/2 5/0 6/3 | 6/0 6/0 6/3 6/0 5/2:1 5/0 | 6/0:0.5 6/0 6/3 6/0 5/0 5/2 4/0 5/2 | 5/0 6/3 6/0:1 6/0:2' },
  { id: 'blues-quai', title: 'Blues du quai', credit: 'Riff original Cordelia', bpm: 88,
    tab: '5/0:1 5/0 4/2 4/4 | 4/2 4/4 4/2 5/4 | 4/0 4/0 3/2 3/4 | 3/2 3/4 3/2 4/4 | 5/0 5/0 4/2 4/4 | 6/0 6/0 5/2 5/4 | 4/0 4/0 3/2 3/4 | 5/0:2 6/0:2' },
  { id: 'arpege-veilleuse', title: 'Veilleuse (arpège la mineur - mi mineur)', credit: ORIGINAL, bpm: 72,
    tab: '5/0:0.5 4/2 3/2 2/1 1/0 2/1 3/2 4/2 | 6/0 4/2 3/0 2/0 1/0 2/0 3/0 4/2 | 5/0 4/2 3/2 2/1 1/0 2/1 3/2 4/2 | 6/0:1 4/2 1/0:2' },
  { id: 'arpege-quatre', title: 'Quatre lanternes (do - sol - la mineur - mi mineur)', credit: ORIGINAL, bpm: 76,
    tab: '5/3:0.5 4/2 3/0 2/1 1/0 2/1 3/0 4/2 | 6/3 4/0 3/0 2/0 1/3 2/0 3/0 4/0 | 5/0 4/2 3/2 2/1 1/0 2/1 3/2 4/2 | 6/0 4/2 3/0 2/0 1/0:2' },
  { id: 'greensleeves', title: 'Greensleeves', credit: TRAD('Air anglais, XVIe siècle'), bpm: 92, beatsPerBar: 3,
    tab: '-:2 A3:1 | C4:2 D4:1 | E4:1.5 F4:0.5 E4:1 | D4:2 B3:1 | G3:1.5 A3:0.5 B3:1 | C4:2 A3:1 | A3:1.5 G#3:0.5 A3:1 | B3:2 G#3:1 | E3:2 A3:1 | C4:2 D4:1 | E4:1.5 F4:0.5 E4:1 | D4:2 B3:1 | G3:1.5 A3:0.5 B3:1 | C4:1.5 B3:0.5 A3:1 | G#3:1.5 F#3:0.5 G#3:1 | A3:3' },
  { id: 'amazing-grace', title: 'Amazing Grace', credit: TRAD('Mélodie « New Britain », 1829'), bpm: 80, beatsPerBar: 3,
    tab: '-:2 D3:1 | G3:2 B3:0.5 G3 | B3:2 A3:1 | G3:2 E3:1 | D3:2 D3:1 | G3:2 B3:0.5 G3 | B3:2 A3:1 | D4:3 | -:2 B3:1 | D4:2 B3:0.5 G3 | B3:2 A3:1 | G3:2 E3:1 | D3:2 D3:1 | G3:2 B3:0.5 G3 | B3:2 A3:1 | G3:3' },
  { id: 'penta-la', title: 'Pentatonique de la, cinquième case', credit: ORIGINAL, bpm: 76,
    tab: '6/5:1 6/8 5/5 5/7 | 4/5 4/7 3/5 3/7 | 2/5 2/8 1/5 1/8 | 1/8 1/5 2/8 2/5 | 3/7 3/5 4/7 4/5 | 5/7 5/5 6/8 6/5' },
  { id: 'final', title: 'La traversée', credit: ORIGINAL, bpm: 88,
    tab: '5/0:0.5 4/2 3/2 2/1 1/0:1 2/1 | 1/3:1 1/0 2/3 2/1 | 5/3:0.5 4/2 3/0 2/1 1/0:1 2/1 | 2/3 2/1 2/0:2 | 4/0:0.5 3/2 2/3 1/1 1/1:1 2/3 | 1/0 2/3 2/1 2/0 | 6/0:0.5 4/2 3/1 2/0 1/0:1 2/0 | 5/0:4' },
];

export const SCORES: ReadonlyMap<string, Score> = new Map(SOURCES.map((s) => [s.id, parseScore(s)]));
export function scoreById(id: string): Score {
  const s = SCORES.get(id);
  if (!s) throw new Error(`partition inconnue : ${id}`);
  return s;
}
