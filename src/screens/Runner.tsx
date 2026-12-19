import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Chords } from '../activities/Chords.tsx';
import { Ear, Echo } from '../activities/Ear.tsx';
import { Hunt } from '../activities/Hunt.tsx';
import { Jam } from '../activities/Jam.tsx';
import { TabPlayer } from '../activities/TabPlayer.tsx';
import { Tuner } from '../activities/Tuner.tsx';
import type { Outcome } from '../activities/types.ts';
import { engine } from '../audio/engine.ts';
import { LESSONS, type Activity } from '../data/curriculum.ts';
import { scoreById } from '../data/scores.ts';
import { recordSession, useData } from '../data/store.ts';
import { sliceBars, type Score } from '../music/tab.ts';
import { Icon } from '../ui/Icon.tsx';
import { MicGate } from '../ui/MicGate.tsx';
import { useWakeLock } from '../ui/hooks.ts';

export interface RunRequest { title: string; goal?: string; tips?: string[]; activity: Activity; lessonId: string | null; score?: Score }

function render(a: Activity, onDone: (o: Outcome) => void, score?: Score): ReactNode {
  switch (a.kind) {
    case 'tune': return <MicGate mode="tuner"><Tuner onDone={onDone} /></MicGate>;
    case 'hunt': return <MicGate><Hunt pool={a.pool} count={a.count} onDone={onDone} /></MicGate>;
    case 'tab': return <MicGate><TabPlayer score={score ?? scoreById(a.score)} mode={a.mode} onDone={onDone} /></MicGate>;
    case 'ear': return <Ear mode={a.mode} intervals={a.intervals} count={a.count} onDone={onDone} />;
    case 'echo': return <MicGate><Echo pool={a.pool} length={a.length} count={a.count} onDone={onDone} /></MicGate>;
    case 'chord': return <MicGate><Chords chords={a.chords} rounds={a.rounds} onDone={onDone} /></MicGate>;
    case 'jam': return <MicGate><Jam root={a.root} scale={a.scale} notes={a.notes} onDone={onDone} /></MicGate>;
  }
}

/** Plein écran : présentation, exercice, bilan. */
export function Runner({ request, onClose, onRun }: { request: RunRequest; onClose: () => void; onRun: (r: RunRequest) => void }) {
  const { settings } = useData();
  const [stage, setStage] = useState<'intro' | 'play' | 'result'>(request.tips ? 'intro' : 'play');
  const [attempt, setAttempt] = useState(0);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [outcome, setOutcome] = useState<{ o: Outcome; stars: number } | null>(null);
  const wake = useWakeLock(settings.wakeLock);

  useEffect(() => () => engine.stopSounds(), []);
  const begin = (): void => {
    void engine.unlock(); // geste indispensable à Safari, même pour les exercices sans micro
    setStartedAt(Date.now());
    setOutcome(null);
    setAttempt((n) => n + 1);
    setStage('play');
  };
  const done = (o: Outcome): void => {
    void recordSession({ kind: request.activity.kind, lessonId: request.lessonId, accuracy: o.accuracy, notes: o.notes, startedAt, timing: o.timing ?? null })
      .then((stars) => { setOutcome({ o, stars }); setStage('result'); });
  };
  const next = useMemo(() => {
    const i = LESSONS.findIndex((l) => l.id === request.lessonId);
    return i >= 0 ? LESSONS[i + 1] ?? null : null;
  }, [request.lessonId]);
  const loop = (bar: number): void => {
    if (request.activity.kind !== 'tab') return;
    const base = request.score ?? scoreById(request.activity.score);
    const one = sliceBars(base, bar, bar);
    const bars = [0, 1, 2].map((k) => one.notes.map((n) => ({ ...n, beat: n.beat + k * one.totalBeats }))).flat();
    onRun({ title: `Boucle, mesure ${bar + 1}`, lessonId: null, activity: { ...request.activity, mode: 'wait' }, score: { ...one, title: `${base.title}, mesure ${bar + 1} en boucle`, notes: bars, totalBeats: one.totalBeats * 3 } });
  };

  return (
    <div className="runner" role="dialog" aria-label={request.title}>
      <header className="runner-head">
        <button className="round" onClick={onClose} aria-label="Quitter"><Icon name="close" /></button>
        <span>{request.title}</span>
        {wake === 'unsupported' || wake === 'refused' ? <small>L’écran peut s’éteindre tout seul</small> : <small />}
      </header>
      {stage === 'intro' && (
        <div className="intro">
          <h1>{request.title}</h1>
          <p className="goal">{request.goal}</p>
          <ul>{request.tips?.map((t) => <li key={t}>{t}</li>)}</ul>
          <button className="primary big" onClick={begin}>Commencer</button>
        </div>
      )}
      {stage === 'play' && <div className="stage" key={attempt}>{render(request.activity, done, request.score)}</div>}
      {stage === 'result' && outcome && (
        <div className="result">
          <div className="stars" role="img" aria-label={`${outcome.stars} étoiles sur 3`}>
            {[1, 2, 3].map((n) => <span key={n} className={n <= outcome.stars ? 'won' : ''} style={{ animationDelay: `${n * 140}ms` }}><Icon name="star" size={96} fill /></span>)}
          </div>
          <h1>{Math.round(outcome.o.accuracy * 100)} %</h1>
          <p className="goal">{outcome.o.summary}</p>
          {outcome.o.timing && <p className="note">En rythme : {Math.abs(outcome.o.timing.meanMs) < 15 ? 'bien calé' : `${Math.abs(outcome.o.timing.meanMs).toFixed(0)} ms ${outcome.o.timing.meanMs < 0 ? 'en avance' : 'en retard'}`} en moyenne, régularité ±{outcome.o.timing.spreadMs.toFixed(0)} ms.</p>}
          <div className="controls">
            {outcome.o.weakBar && <button onClick={() => loop(outcome.o.weakBar!.bar)}><Icon name="replay" /> Travailler la mesure {outcome.o.weakBar.bar + 1}</button>}
            <button onClick={begin}>Recommencer</button>
            {next && outcome.stars > 0
              ? <button className="primary" onClick={() => onRun({ ...next, lessonId: next.id })}>Suite : {next.title}</button>
              : <button className="primary" onClick={onClose}>Terminer</button>}
          </div>
        </div>
      )}
    </div>
  );
}
