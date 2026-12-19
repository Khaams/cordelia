import { useRef, useState } from 'react';
import { engine } from '../audio/engine.ts';
import { getData, recordAttempt, useData } from '../data/store.ts';
import { midiAt, noteName, ORDINAL, samePosition, type Position } from '../music/theory.ts';
import { pickNext } from '../practice/adaptive.ts';
import { errorKind } from '../practice/attempts.ts';
import { STRING_COLORS } from '../ui/colors.ts';
import { Fretboard, type Marker } from '../ui/Fretboard.tsx';
import { useRaf } from '../ui/hooks.ts';
import { positionSkill, type ActivityProps } from './types.ts';
import { useTarget } from './useTarget.ts';

const idOf = (p: Position): string => positionSkill(p.string, p.fret);
/** Temps laissé avant de montrer la case : court pour une note mal connue, puis l'aide s'efface. */
export const hintDelay = (guided: number): number => (guided < 0.4 ? 0 : guided < 0.7 ? 3500 : 7000);

/** Chasse aux notes adaptative : le tirage favorise les cases fragiles, l'aide s'efface avec la maîtrise. */
export function Hunt({ pool, count, onDone, onProgress, resume, exercise }: ActivityProps & { pool: Position[]; count: number }) {
  const { settings } = useData();
  const draw = (last: Position | null): Position => pickNext(pool, idOf, getData().skills, last, Date.now());
  const [round, setRound] = useState(() => ({ index: Math.min(resume?.done ?? 0, count - 1), target: draw(null), failed: false, startedAt: performance.now() }));
  const [played, setPlayed] = useState<{ text: string; tone: 'good' | 'bad' } | null>(null);
  const [hint, setHint] = useState(false);
  const [combo, setCombo] = useState(0);
  const correct = useRef(resume?.correct ?? 0);
  const unclear = useRef(resume?.unclear ?? 0);
  const finished = useRef(false);
  const { target } = round, midi = midiAt(target);
  const guided = getData().skills.get(idOf(target))?.guided ?? 0.3;
  const frets = Math.max(5, ...pool.map((p) => p.fret));

  useRaf(() => {
    if (!hint && (round.failed || performance.now() - round.startedAt > hintDelay(guided))) setHint(true);
  });

  useTarget(midi, round.index, {
    hit: (e, ms, acoustic, credited) => {
      if (finished.current) return;
      const ok = !round.failed;
      // Après une erreur ou un indice, la réussite est aidée : elle ne prouve pas que la case est connue.
      recordAttempt({ activity: 'hunt', exercise, skills: [idOf(target)], evaluated: credited ? [idOf(target)] : [], assistance: hint || round.failed ? 'indice' : 'aucune', result: credited ? 'reussi' : 'non-evaluable', responseMs: ms, target: midi, heard: e.midi, cents: Math.round(e.cents), acoustic });
      if (!credited && ok) unclear.current++;
      else if (ok) correct.current++;
      setCombo(ok ? combo + 1 : 0);
      setPlayed({ text: `${noteName(midi, settings.notation)} !`, tone: 'good' });
      if (round.index + 1 >= count) {
        finished.current = true;
        const judged = Math.max(1, count - unclear.current);
        setTimeout(() => onDone({ accuracy: correct.current / judged, notes: count, summary: `${correct.current} notes sur ${judged} trouvées du premier coup.`, errors: { insertions: 0, omissions: 0, substitutions: judged - correct.current, unclear: unclear.current } }), 700);
        return;
      }
      onProgress?.({ done: round.index + 1, total: count, correct: correct.current, unclear: unclear.current });
      setHint(false);
      setRound({ index: round.index + 1, target: draw(target), failed: false, startedAt: performance.now() });
    },
    wrong: (e, ms, acoustic) => {
      if (finished.current) return;
      recordAttempt({ activity: 'hunt', exercise, skills: [idOf(target)], evaluated: [idOf(target)], assistance: hint || round.failed ? 'indice' : 'aucune', result: 'echoue', error: errorKind(midi, e.midi), responseMs: ms, target: midi, heard: e.midi, acoustic });
      setCombo(0);
      const octave = (e.midi - midi) % 12 === 0;
      setPlayed({ text: octave ? 'Bonne note, mais une autre octave' : `C’était ${noteName(e.midi, settings.notation)}`, tone: 'bad' });
      if (!round.failed) setRound({ ...round, failed: true });
    },
  });

  const markers: Marker[] = hint ? [{ ...target, tone: 'target' }] : pool.filter((p) => !samePosition(p, target) && p.fret === 0).map((p) => ({ ...p, tone: 'soft', strength: 0.35 }));
  return (
    <div className="activity">
      <Hud index={round.index} count={count} combo={combo} />
      <div className="prompt" key={round.index}>
        <span className="prompt-kicker">Joue</span>
        <strong style={{ color: STRING_COLORS[target.string] }}>{noteName(midi, settings.notation)}</strong>
        <span className="prompt-where">{ORDINAL[target.string]} corde{hint ? (target.fret ? `, case ${target.fret}` : ', à vide') : ''}</span>
      </div>
      <p className={`feedback ${played?.tone ?? ''}`} aria-live="polite">{played?.text ?? '\u00a0'}</p>
      <Fretboard frets={frets} notation={settings.notation} markers={markers} ringing={hint ? target.string : null} />
      <button className="ghost" onClick={() => engine.pluck(midi, 0, { duration: 1.2 })}>Écouter la note</button>
    </div>
  );
}

export function Hud({ index, count, combo }: { index: number; count: number; combo?: number }) {
  return (
    <div className="hud">
      <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={count} aria-valuenow={index}><i style={{ transform: `scaleX(${index / count})` }} /></div>
      <span className="count">{Math.min(index + 1, count)}/{count}</span>
      {combo !== undefined && combo >= 3 && <span className="combo">Série de {combo}</span>}
    </div>
  );
}
