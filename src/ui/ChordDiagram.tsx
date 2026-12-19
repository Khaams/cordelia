import type { ChordShape } from '../music/theory.ts';
import { INK, IVORY, STRING_COLORS } from './colors.ts';
import type { StringNumber } from '../music/theory.ts';

/** Diagramme vertical classique : 6e corde à gauche. `done` = nombre de cordes déjà validées. */
export function ChordDiagram({ chord, done = -1, size = 260 }: { chord: ChordShape; done?: number; size?: number }) {
  const gap = 32, left = 24, top = 44, rows = 4, row = 44;
  const played = chord.frets.map((f, i) => ({ f, i })).filter((s) => s.f !== null);
  return (
    <svg className="chord" width={size} viewBox={`0 0 ${left * 2 + gap * 5} ${top + rows * row + 14}`} role="img"
      aria-label={`Accord ${chord.fr} : ${chord.frets.map((f, i) => `corde ${6 - i} ${f === null ? 'étouffée' : f === 0 ? 'à vide' : `case ${f}`}`).join(', ')}`}>
      <rect x={left - 2} y={top - 6} width={gap * 5 + 4} height={7} rx={2} fill="#f3e8d4" />
      {Array.from({ length: rows }, (_, i) => <line key={i} x1={left} x2={left + gap * 5} y1={top + (i + 1) * row} y2={top + (i + 1) * row} stroke="#8d8172" strokeWidth={2.5} />)}
      {chord.frets.map((f, i) => {
        const s = (6 - i) as StringNumber, order = played.findIndex((p) => p.i === i), x = left + i * gap;
        const color = order >= 0 && order < done ? IVORY : STRING_COLORS[s];
        return (
          <g key={i}>
            <line x1={x} x2={x} y1={top} y2={top + rows * row} stroke={f === null ? '#5c5147' : '#d9cdbb'} strokeWidth={1.5 + s * 0.4} />
            {f === null && <path d={`M${x - 7} 14l14 14m0-14l-14 14`} stroke="#b3a595" strokeWidth={3} strokeLinecap="round" />}
            {f === 0 && <circle cx={x} cy={21} r={9} fill={order < done ? color : 'none'} stroke={color} strokeWidth={4} />}
            {f ? <><circle cx={x} cy={top + (f - 0.5) * row} r={14.5} fill={color} /><text x={x} y={top + (f - 0.5) * row + 6} className="marker-label" style={{ fontSize: 17 }} fill={INK}>{chord.fingers[i]}</text></> : null}
            {order >= 0 && order === done && <circle cx={x} cy={f ? top + (f - 0.5) * row : 21} r={f ? 20 : 15} fill="none" stroke="#fff" strokeWidth={3} className="halo" />}
          </g>
        );
      })}
    </svg>
  );
}
