import { SCORES } from '../data/scores.ts';
import { useData } from '../data/store.ts';
import type { Position, StringNumber } from '../music/theory.ts';
import { barCount } from '../music/tab.ts';
import type { RunRequest } from './Runner.tsx';

const range = (strings: StringNumber[], frets: number[]): Position[] => strings.flatMap((string) => frets.map((fret) => ({ string, fret })));
const GAMES: Array<{ name: string; text: string; tone: string; request: RunRequest }> = [
  { name: 'Chasse aux notes', text: 'Trouve la case avant l’indice. Première position.', tone: '#ffd04a', request: { title: 'Chasse aux notes', lessonId: null, activity: { kind: 'hunt', count: 20, pool: range([1, 2, 3, 4, 5, 6], [0, 1, 2, 3]) } } },
  { name: 'Haut du manche', text: 'La même chasse, des cases 5 à 8.', tone: '#ff7f5c', request: { title: 'Haut du manche', lessonId: null, activity: { kind: 'hunt', count: 20, pool: range([1, 2, 3, 4, 5, 6], [5, 7, 8]) } } },
  { name: 'Écho', text: 'Écoute trois notes, rejoue-les.', tone: '#7fd957', request: { title: 'Écho', lessonId: null, activity: { kind: 'echo', length: 3, count: 10, pool: range([1, 2, 3], [0, 1, 2, 3]).filter((p) => p.string === 3 ? p.fret % 2 === 0 : p.fret !== 2) } } },
  { name: 'Intervalles', text: 'Nomme l’écart entre deux notes. Sans guitare.', tone: '#5aa9ff', request: { title: 'Intervalles', lessonId: null, activity: { kind: 'ear', mode: 'interval', intervals: [1, 2, 3, 4, 5, 7, 9, 12], count: 15 } } },
  { name: 'Accords égrenés', text: 'Huit accords, une corde à la fois.', tone: '#c07bff', request: { title: 'Accords égrenés', lessonId: null, activity: { kind: 'chord', chords: ['Em', 'Am', 'C', 'G', 'D', 'E', 'A', 'Dm'], rounds: 1 } } },
];

export function Play({ onRun }: { onRun: (r: RunRequest) => void }) {
  const { settings } = useData();
  return (
    <div className="screen">
      <h1>Jeux</h1>
      <div className="games">
        {GAMES.map((g) => (
          <button key={g.name} className="game" style={{ '--c': g.tone } as React.CSSProperties} onClick={() => onRun(g.request)}>
            <strong>{g.name}</strong><span>{g.text}</span>
          </button>
        ))}
      </div>
      <h2>Morceaux et exercices</h2>
      <ul className="songs">
        {[...SCORES.values()].map((s) => (
          <li key={s.id}>
            <div><strong>{s.title}</strong><span>{s.credit}, {barCount(s)} mesures</span></div>
            <button onClick={() => onRun({ title: s.title, lessonId: null, activity: { kind: 'tab', score: s.id, mode: 'wait' } })}>À ton rythme</button>
            <button onClick={() => onRun({ title: s.title, lessonId: null, activity: { kind: 'tab', score: s.id, mode: 'tempo' } })}>Au tempo <small>{Math.round(s.bpm * (settings.tempo[s.id] ?? 0.75))} BPM</small></button>
          </li>
        ))}
      </ul>
    </div>
  );
}
