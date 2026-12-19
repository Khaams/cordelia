import { useRef, useState } from 'react';
import { engine } from '../audio/engine.ts';
import { recordAttempt, useData } from '../data/store.ts';
import { chordById, chordPositions, midiAt, noteName, ORDINAL } from '../music/theory.ts';
import { ChordDiagram } from '../ui/ChordDiagram.tsx';
import { Fretboard } from '../ui/Fretboard.tsx';
import { Hud } from './Hunt.tsx';
import { chordSkill, type ActivityProps } from './types.ts';
import { useTarget } from './useTarget.ts';

/** Accords égrenés : chaque corde est vérifiée seule. Les accords grattés demandent une analyse polyphonique, absente ici. */
export function Chords({ chords, rounds, onDone }: ActivityProps & { chords: string[]; rounds: number }) {
  const { settings } = useData();
  const order = Array.from({ length: rounds }, () => chords).flat();
  const [s, setS] = useState({ chord: 0, step: 0, failed: false });
  const [message, setMessage] = useState<string | null>(null);
  const clean = useRef(0);
  const startedAt = useRef(performance.now());
  const finished = useRef(false);
  const chord = chordById(order[s.chord]!), strings = chordPositions(chord), target = strings[s.step]!;
  const total = order.reduce((n, id) => n + chordPositions(chordById(id)).length, 0);

  useTarget(midiAt(target), s.chord * 10 + s.step, {
    hit: () => {
      if (finished.current) return;
      if (!s.failed) clean.current++;
      setMessage(null);
      if (s.step + 1 < strings.length) { setS({ ...s, step: s.step + 1, failed: false }); return; }
      recordAttempt({ skill: chordSkill(chord.id), ok: !s.failed, ms: performance.now() - startedAt.current });
      startedAt.current = performance.now();
      if (s.chord + 1 < order.length) { setMessage(`${chord.fr} : complet`); setS({ chord: s.chord + 1, step: 0, failed: false }); return; }
      finished.current = true;
      setTimeout(() => onDone({ accuracy: clean.current / total, notes: total, summary: `${clean.current} cordes nettes sur ${total}.` }), 700);
    },
    wrong: (e) => {
      setMessage(`${noteName(e.midi, settings.notation)} entendu : vérifie la ${ORDINAL[target.string]} corde`);
      if (!s.failed) setS({ ...s, failed: true });
    },
  });
  const play = (): void => {
    void engine.unlock().then(() => { const t = engine.now + 0.05; strings.forEach((p, i) => engine.pluck(midiAt(p), t + i * 0.05, { gain: 0.4, duration: 2 })); });
  };
  return (
    <div className="activity chords">
      <Hud index={s.chord} count={order.length} />
      <div className="chord-row">
        <ChordDiagram chord={chord} done={s.step} size={300} />
        <div className="chord-text">
          <h2>{settings.notation === 'fr' ? chord.fr : chord.en}</h2>
          <p className="prompt-where">{ORDINAL[target.string]} corde, {target.fret ? `case ${target.fret}` : 'à vide'}</p>
          <p className={`feedback ${s.failed ? 'bad' : 'good'}`} aria-live="polite">{message ?? '\u00a0'}</p>
          <button className="ghost" onClick={play}>Écouter l’accord</button>
        </div>
      </div>
      <Fretboard frets={5} notation={settings.notation} ringing={target.string} markers={strings.map((p, i) => ({ ...p, tone: i < s.step ? 'good' : i === s.step ? 'target' : 'soft', strength: i > s.step ? 0.6 : 1 }))} />
    </div>
  );
}
