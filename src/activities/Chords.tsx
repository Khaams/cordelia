import { useRef, useState } from 'react';
import { engine } from '../audio/engine.ts';
import { recordAttempt, useData } from '../data/store.ts';
import { chordById, chordPositions, midiAt, noteName, ORDINAL } from '../music/theory.ts';
import { ChordDiagram } from '../ui/ChordDiagram.tsx';
import { Fretboard } from '../ui/Fretboard.tsx';
import { Hud } from './Hunt.tsx';
import { chordSkill, positionSkill, type ActivityProps } from './types.ts';
import { useTarget } from './useTarget.ts';

/** Accords égrenés : chaque corde est vérifiée seule. Les accords grattés demandent une analyse polyphonique, absente ici. */
export function Chords({ chords, rounds, onDone, onProgress, resume, exercise }: ActivityProps & { chords: string[]; rounds: number }) {
  const { settings } = useData();
  const order = Array.from({ length: rounds }, () => chords).flat();
  const [s, setS] = useState({ chord: Math.min(resume?.done ?? 0, order.length - 1), step: 0, failed: false, faults: 0, unclear: 0 });
  const [message, setMessage] = useState<string | null>(null);
  const clean = useRef(resume?.correct ?? 0);
  const unclear = useRef(resume?.unclear ?? 0);
  const startedAt = useRef(performance.now());
  const finished = useRef(false);
  const chord = chordById(order[s.chord]!), strings = chordPositions(chord), target = strings[s.step]!;
  const total = order.reduce((n, id) => n + chordPositions(chordById(id)).length, 0);

  useTarget(midiAt(target), s.chord * 10 + s.step, {
    hit: (e, _, acoustic, credited) => {
      if (finished.current) return;
      const doubt = s.unclear + (credited ? 0 : 1);
      if (!s.failed) { if (credited) clean.current++; else unclear.current++; }
      setMessage(null);
      if (s.step + 1 < strings.length) { setS({ ...s, step: s.step + 1, failed: false, unclear: doubt }); return; }
      // L'accord est réussi si toutes ses cordes l'ont été, et non la dernière seulement.
      const result = s.faults ? 'echoue' as const : doubt ? 'non-evaluable' as const : 'reussi' as const;
      recordAttempt({ activity: 'chord', exercise, skills: [chordSkill(chord.id), ...strings.map((p) => positionSkill(p.string, p.fret))], evaluated: result === 'non-evaluable' ? [] : [chordSkill(chord.id)], assistance: 'guide', result, ...(s.faults ? { error: 'corde-ratee' as const } : {}), responseMs: performance.now() - startedAt.current, target: midiAt(target), heard: e.midi, difficulty: strings.length, acoustic });
      if (s.chord + 1 < order.length) onProgress?.({ done: s.chord + 1, total: order.length, correct: clean.current, unclear: unclear.current });
      startedAt.current = performance.now();
      if (s.chord + 1 < order.length) { setMessage(`${chord.fr} : complet`); setS({ chord: s.chord + 1, step: 0, failed: false, faults: 0, unclear: 0 }); return; }
      finished.current = true;
      setTimeout(() => onDone({ accuracy: clean.current / Math.max(1, total - unclear.current), notes: total, summary: `${clean.current} cordes nettes sur ${Math.max(1, total - unclear.current)}.`, errors: { insertions: 0, omissions: 0, substitutions: total - unclear.current - clean.current, unclear: unclear.current } }), 700);
    },
    wrong: (e) => {
      setMessage(`${noteName(e.midi, settings.notation)} entendu : vérifie la ${ORDINAL[target.string]} corde`);
      if (!s.failed) setS({ ...s, failed: true, faults: s.faults + 1 });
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
