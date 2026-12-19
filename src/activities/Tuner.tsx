import { useRef, useState } from 'react';
import { engine } from '../audio/engine.ts';
import { midiToFreq } from '../audio/dsp/pitch.ts';
import { useData } from '../data/store.ts';
import { noteName, octaveOf, ORDINAL, STANDARD_TUNING, type StringNumber } from '../music/theory.ts';
import { STRING_COLORS } from '../ui/colors.ts';
import { Icon } from '../ui/Icon.tsx';
import { useCanvas } from '../ui/hooks.ts';
import type { ActivityProps } from './types.ts';

const ORDER: StringNumber[] = [6, 5, 4, 3, 2, 1];
const IN_TUNE = 4; // cents
const HOLD = 0.7; // s de stabilité avant validation

interface Reading { midi: number; cents: number; freq: number }

/** `guided` : les six cordes une à une (leçon). Sinon accordeur chromatique libre. */
export function Tuner({ onDone }: Partial<ActivityProps>) {
  const { settings } = useData();
  const guided = !!onDone;
  const [locked, setLocked] = useState<StringNumber | null>(guided ? 6 : null);
  const [done, setDone] = useState<ReadonlySet<StringNumber>>(new Set());
  const [reading, setReading] = useState<Reading | null>(null);
  const s = useRef({ history: [] as number[], shown: 0, freq: 0, lastTime: 0, quiet: 0, heldSince: 0, midi: 0, published: 0 });

  const success = (string: StringNumber): void => {
    if (done.has(string)) return;
    const next = new Set(done).add(string);
    setDone(next);
    if (!guided) return;
    const following = ORDER.find((x) => !next.has(x)) ?? null;
    setLocked(following);
    if (!following) setTimeout(() => onDone({ accuracy: 1, notes: 6, summary: 'Six cordes justes. Ta guitare est prête.' }), 900);
  };

  const canvas = useCanvas((g, w, h, t) => {
    const r = s.current, f = engine.latest.frame;
    if (f && f.time !== r.lastTime) {
      r.lastTime = f.time;
      if (f.freq && f.clarity > 0.92 && f.db > f.gateDb) {
        let m = 69 + 12 * Math.log2(f.freq / settings.a4);
        if (locked) {
          // En fin de note le fondamental s'éteint avant ses harmoniques : on replie sur l'octave de la corde visée.
          const target = STANDARD_TUNING[locked];
          while (m - target > 9) m -= 12;
          while (target - m > 9) m += 12;
        }
        if (r.history.length && Math.abs(m - r.history[r.history.length - 1]!) > 0.8) r.history = [];
        r.history.push(m);
        if (r.history.length > 11) r.history.shift();
        r.freq = f.freq;
        r.quiet = 0;
      } else if (++r.quiet > 45) { r.history = []; r.heldSince = 0; }
    }
    const active = r.history.length >= 4;
    const pitch = active ? [...r.history].sort((a, b) => a - b)[r.history.length >> 1]! : 0;
    const midi = locked ? STANDARD_TUNING[locked] : Math.round(pitch);
    const cents = active ? (pitch - midi) * 100 : 0;
    if (midi !== r.midi) { r.midi = midi; r.shown = cents; r.heldSince = 0; }
    r.shown += (cents - r.shown) * 0.22;
    const ok = active && Math.abs(cents) <= IN_TUNE;
    if (ok && r.quiet === 0) {
      r.heldSince ||= t;
      if (t - r.heldSince > HOLD * 1000) {
        const string = locked ?? ORDER.find((x) => STANDARD_TUNING[x] === midi);
        if (string) success(string);
      }
    } else if (!ok) r.heldSince = 0;
    if (t - r.published > 120) {
      r.published = t;
      setReading(active ? { midi, cents, freq: r.freq } : null);
    }
    drawGauge(g, w, h, active ? r.shown : null, ok);
  });

  const target = reading ?? (locked ? { midi: STANDARD_TUNING[locked], cents: 0, freq: 0 } : null);
  const verdict = !reading ? (locked ? `Pince la ${ORDINAL[locked]} corde` : 'Pince une corde')
    : Math.abs(reading.cents) <= IN_TUNE ? 'Juste' : reading.cents < 0 ? 'Trop bas : tends la corde' : 'Trop haut : détends la corde';
  return (
    <div className="tuner">
      <div className="tuner-main">
        <canvas ref={canvas} className="gauge" />
        <div className={`tuner-note ${reading && Math.abs(reading.cents) <= IN_TUNE ? 'ok' : ''}`} aria-live="polite">
          {target ? <>{noteName(target.midi, settings.notation)}<sub>{octaveOf(target.midi)}</sub></> : '–'}
        </div>
        <p className="verdict">{verdict}</p>
        <p className="tuner-detail">{reading ? `${reading.cents > 0 ? '+' : ''}${reading.cents.toFixed(0)} cents · ${reading.freq.toFixed(1)} Hz` : `La ${settings.a4} Hz`}</p>
      </div>
      <div className="pegs" role="group" aria-label="Cordes">
        {ORDER.map((x) => (
          <button key={x} className={`peg ${locked === x ? 'on' : ''} ${done.has(x) ? 'done' : ''}`} style={{ '--c': STRING_COLORS[x] } as React.CSSProperties}
            aria-pressed={locked === x} onClick={() => setLocked(locked === x && !guided ? null : x)}>
            <b>{noteName(STANDARD_TUNING[x], settings.notation)}</b>
            <span>{done.has(x) ? <Icon name="check" size={22} /> : `${ORDINAL[x]} corde`}</span>
          </button>
        ))}
        {!guided && <button className={`peg auto ${locked === null ? 'on' : ''}`} aria-pressed={locked === null} onClick={() => setLocked(null)}><b>Auto</b><span>chromatique</span></button>}
        <button className="peg auto" onClick={() => { void engine.unlock(); engine.pluck(target?.midi ?? 69, 0, { duration: 2.2 }); }}><b>Écouter</b><span>{target ? `${midiToFreq(target.midi, settings.a4).toFixed(1)} Hz` : 'la note'}</span></button>
      </div>
    </div>
  );
}

function drawGauge(g: CanvasRenderingContext2D, w: number, h: number, cents: number | null, ok: boolean): void {
  const cx = w / 2, r = Math.min(w * 0.47, h * 0.92), cy = Math.min(h - 8, r + 14);
  const angle = (c: number): number => -Math.PI / 2 + (Math.max(-50, Math.min(50, c)) / 50) * 1.18;
  g.lineCap = 'round';
  for (let c = -50; c <= 50; c += 5) {
    const a = angle(c), major = c % 25 === 0;
    g.strokeStyle = Math.abs(c) <= 5 ? '#6fdc9a' : major ? '#d9cdbb' : '#6b5f54';
    g.lineWidth = c === 0 ? 8 : major ? 5 : 3;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    g.lineTo(cx + Math.cos(a) * (r - (major ? 34 : 20)), cy + Math.sin(a) * (r - (major ? 34 : 20)));
    g.stroke();
  }
  g.strokeStyle = 'rgba(111,220,154,.22)';
  g.lineWidth = 16;
  g.beginPath();
  g.arc(cx, cy, r - 52, angle(-IN_TUNE), angle(IN_TUNE));
  g.stroke();
  if (cents === null) return;
  const a = angle(cents), color = ok ? '#6fdc9a' : Math.abs(cents) < 15 ? '#ffc645' : '#ff7f5c';
  g.strokeStyle = color;
  g.lineWidth = 10;
  g.shadowColor = color;
  g.shadowBlur = ok ? 34 : 14;
  g.beginPath();
  g.moveTo(cx + Math.cos(a) * (r * 0.58), cy + Math.sin(a) * (r * 0.58));
  g.lineTo(cx + Math.cos(a) * (r - 44), cy + Math.sin(a) * (r - 44));
  g.stroke();
  g.shadowBlur = 0;
}
