import { useMemo } from 'react';
import { midiAt, noteName, samePosition, STRINGS, type Notation, type Position, type StringNumber } from '../music/theory.ts';
import { usePortrait } from './hooks.ts';
import { BAD, GOOD, INK, IVORY, STRING_COLORS } from './colors.ts';

export interface Marker extends Position {
  label?: string;
  /** `target` : à jouer. `lit` : entendue. `good` / `bad` : verdict. `soft` : repère discret. */
  tone: 'target' | 'lit' | 'good' | 'bad' | 'soft';
  /** Opacité de 0 à 1 (carte de maîtrise). */
  strength?: number;
}
interface Props {
  markers?: readonly Marker[];
  frets?: number;
  notation?: Notation;
  onPick?: (p: Position) => void;
  label?: string;
  /** Corde à faire vibrer (retour visuel d'une note réellement captée). */
  ringing?: StringNumber | null;
}

const ROW = 46, TOP = 34, NUT = 86;
const INLAYS = [3, 5, 7, 9, 12];

/** Manche vu comme une tablature : mi aigu en haut. Cases élargies vers les aigus pour rester touchables. */
export function Fretboard({ markers = [], frets = 5, notation = 'fr', onPick, label = 'Manche de guitare', ringing = null }: Props) {
  const W = usePortrait() ? 800 : 1200;
  const height = TOP * 2 + ROW * 5 + 34;
  const x = useMemo(() => {
    const ratio = 0.975; // moins resserré qu'un vrai manche
    const widths = Array.from({ length: frets }, (_, i) => ratio ** i);
    const total = widths.reduce((a, b) => a + b, 0);
    const edges = [NUT];
    for (const w of widths) edges.push(edges[edges.length - 1]! + (w / total) * (W - NUT - 14));
    return edges;
  }, [frets, W]);
  const center = (fret: number): number => (fret === 0 ? NUT / 2 : (x[fret - 1]! + x[fret]!) / 2);
  const y = (s: number): number => TOP + (s - 1) * ROW;
  const bottom = y(6) + TOP;

  return (
    <svg className="fretboard" viewBox={`0 0 ${W} ${height}`} role={onPick ? 'group' : 'img'} aria-label={label}>
      <defs>
        <linearGradient id="wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4a2e22" /><stop offset="0.5" stopColor="#3b241b" /><stop offset="1" stopColor="#2c1a14" />
        </linearGradient>
      </defs>
      <rect x={NUT - 8} y={0} width={W - NUT + 8} height={bottom} rx={10} fill="url(#wood)" />
      {INLAYS.filter((f) => f <= frets).map((f) => f === 12
        ? <g key={f} fill="#e9dcc6" opacity={0.28}><circle cx={center(f)} cy={y(2.5)} r={11} /><circle cx={center(f)} cy={y(4.5)} r={11} /></g>
        : <circle key={f} cx={center(f)} cy={y(3.5)} r={11} fill="#e9dcc6" opacity={0.28} />)}
      {x.slice(1).map((v, i) => <rect key={i} x={v - 2.5} y={0} width={5} height={bottom} fill="#a89c8c" />)}
      <rect x={NUT - 10} y={0} width={10} height={bottom} rx={3} fill="#f3e8d4" />
      {STRINGS.map((s) => (
        <line key={s} x1={4} x2={W} y1={y(s)} y2={y(s)} stroke={ringing === s ? STRING_COLORS[s] : '#d9cdbb'} strokeWidth={1.6 + s * 0.65} className={ringing === s ? 'ringing' : undefined} />
      ))}
      {Array.from({ length: frets }, (_, i) => (
        <text key={i} x={center(i + 1)} y={height - 8} className="fret-number">{i + 1}</text>
      ))}
      {markers.map((m, i) => {
        const soft = m.tone === 'soft';
        const color = m.tone === 'good' ? IVORY : m.tone === 'bad' ? BAD : soft ? '#2a1912' : STRING_COLORS[m.string];
        const text = m.label ?? noteName(midiAt(m), notation);
        return (
          <g key={`${i}-${m.string}-${m.fret}`} className={`marker ${m.tone}`} opacity={m.strength ?? 1} transform={`translate(${center(m.fret)} ${y(m.string)})`}>
            {m.tone === 'target' && <circle r={30} fill="none" stroke={color} strokeWidth={4} className="halo" />}
            <circle r={m.tone === 'good' ? 23 : 20} fill={color} stroke={m.tone === 'good' ? GOOD : soft ? IVORY : 'none'} strokeWidth={m.tone === 'good' ? 6 : 2.5} />
            {text && <text y={7} fill={soft ? IVORY : INK} className="marker-label" style={{ fontSize: text.length > 3 ? 17 : 20 }}>{text}</text>}
          </g>
        );
      })}
      {onPick && STRINGS.flatMap((s) => Array.from({ length: frets + 1 }, (_, fret) => {
        const left = fret === 0 ? 0 : x[fret - 1]!, right = fret === 0 ? NUT - 8 : x[fret]!;
        const p: Position = { string: s, fret };
        const active = markers.some((m) => samePosition(m, p));
        return (
          <rect key={`${s}-${fret}`} x={left} y={y(s) - ROW / 2} width={right - left} height={ROW} fill="transparent" role="button"
            aria-label={`Corde ${s}, ${fret ? `case ${fret}` : 'à vide'} : ${noteName(midiAt(p), notation)}`} aria-pressed={active} onPointerDown={() => onPick(p)} />
        );
      }))}
    </svg>
  );
}
