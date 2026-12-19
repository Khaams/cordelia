import { useEffect, useRef, useState } from 'react';
import { GROOVES, hit as drum } from '../audio/drums.ts';
import { engine } from '../audio/engine.ts';
import { Transport } from '../audio/transport.ts';
import { getData, recordAttempt, useData } from '../data/store.ts';
import { inScale, midiAt, noteName, positionsOf, STRINGS, type Position, type ScaleName } from '../music/theory.ts';
import { Fretboard, type Marker } from '../ui/Fretboard.tsx';
import { Icon } from '../ui/Icon.tsx';
import { useNote } from '../ui/hooks.ts';
import type { ActivityProps } from './types.ts';

/** Improvisation : la gamme s'allume sur le manche et chaque note réellement jouée s'y inscrit. */
export function Jam({ root, scale, notes, onDone, exercise }: Partial<ActivityProps> & { root: number; scale: ScaleName; notes?: number }) {
  const { settings } = useData();
  const [backing, setBacking] = useState(false);
  const [bpm, setBpm] = useState(84);
  const [last, setLast] = useState<{ midi: number; inside: boolean } | null>(null);
  const [count, setCount] = useState({ total: 0, inside: 0 });
  const transport = useRef<Transport | null>(null);
  const finished = useRef(false);
  const frets = 8;

  const toggle = (): void => {
    if (backing) { transport.current?.stop(); engine.stopSounds(); setBacking(false); return; }
    void engine.unlock().then(() => {
      const groove = GROOVES[1]!, low = 40 + ((root - 4 + 12) % 12);
      const bass = [0, 0, 3, 5].map((d) => (low + d > 52 ? low + d - 12 : low + d)); // i i III iv : marche avec la pentatonique mineure
      const t = new Transport({
        bpm, stepsPerBeat: 4,
        onStep: (step, time) => {
          const s = step % 16, v = getData().settings.clickVolume;
          if (groove.kick.includes(s)) drum('kick', time, v);
          if (groove.snare.includes(s)) drum('snare', time, v);
          if (groove.hat.includes(s)) drum('hat', time, v);
          if (s === 0 || s === 6 || s === 10) engine.pluck(bass[Math.floor(step / 16) % 4]!, time, { gain: 0.55, duration: 0.9, mute: false });
        },
      });
      transport.current = t;
      t.start();
      setBacking(true);
    });
  };
  useEffect(() => () => { transport.current?.stop(); engine.stopSounds(); }, []);
  useEffect(() => { transport.current?.setBpm(bpm); }, [bpm]);

  useNote((e) => {
    if (finished.current || e.revises) return;
    const inside = inScale(e.midi, root, scale);
    setLast({ midi: e.midi, inside });
    const next = { total: count.total + 1, inside: count.inside + (inside ? 1 : 0) };
    setCount(next);
    if (notes && next.total >= notes && onDone) {
      finished.current = true;
      transport.current?.stop();
      recordAttempt({ activity: 'jam', exercise, skills: [`scale:${scale}`], evaluated: [], assistance: 'guide', result: 'reussi', exploration: true, difficulty: next.inside / next.total });
      setTimeout(() => onDone({ accuracy: 1, creative: true, notes: next.total, summary: next.inside === next.total ? `${next.total} notes, toutes dans la gamme.` : `${next.total} notes, dont ${next.total - next.inside} hors de la gamme : des tensions à résoudre, pas des fautes.` }), 900);
    }
  }, true, true);

  const scaleMarkers: Marker[] = STRINGS.flatMap((string) => Array.from({ length: frets + 1 }, (_, fret): Position => ({ string, fret })))
    .filter((p) => inScale(midiAt(p), root, scale))
    .map((p) => ({ ...p, tone: 'soft', strength: (midiAt(p) - root) % 12 === 0 ? 1 : 0.5 }));
  const heard: Marker[] = last ? positionsOf(last.midi, frets).map((p) => ({ ...p, tone: last.inside ? 'good' : 'bad' })) : [];
  return (
    <div className="activity">
      <div className="prompt">
        <span className="prompt-kicker">{noteName(root, settings.notation)} {scale}</span>
        <strong>{last ? noteName(last.midi, settings.notation) : 'Joue'}</strong>
        <span className="prompt-where">{notes ? `${count.total} sur ${notes} notes` : `${count.total} notes jouées`}{count.total > 0 ? `, ${Math.round((100 * count.inside) / count.total)} % dans la gamme` : ''}</span>
      </div>
      <Fretboard frets={frets} notation={settings.notation} markers={[...scaleMarkers.filter((m) => !heard.some((h) => h.string === m.string && h.fret === m.fret)), ...heard]} />
      <div className="controls">
        <button className={backing ? '' : 'primary'} onClick={toggle}><Icon name={backing ? 'stop' : 'play'} fill /> {backing ? 'Couper le groupe' : 'Lancer le groupe'}</button>
        <div className="stepper" role="group" aria-label="Tempo">
          <button aria-label="Ralentir" onClick={() => setBpm(Math.max(50, bpm - 4))}>−</button><output>{bpm} <small>BPM</small></output><button aria-label="Accélérer" onClick={() => setBpm(Math.min(160, bpm + 4))}>+</button>
        </div>
      </div>
      {backing && <p className="note">Utilise un casque filaire : sans lui, le micro entend aussi la basse et les notes comptées ne sont plus fiables.</p>}
    </div>
  );
}
