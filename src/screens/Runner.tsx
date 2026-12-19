import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Chords } from '../activities/Chords.tsx';
import { Ear, Echo } from '../activities/Ear.tsx';
import { Hunt } from '../activities/Hunt.tsx';
import { Jam } from '../activities/Jam.tsx';
import { TabPlayer } from '../activities/TabPlayer.tsx';
import { Tuner } from '../activities/Tuner.tsx';
import type { ActivityProps, Outcome, ProgressPoint } from '../activities/types.ts';
import { engine } from '../audio/engine.ts';
import { LESSONS, type Activity } from '../data/curriculum.ts';
import { scoreById } from '../data/scores.ts';
import type { Paused } from '../data/db.ts';
import { forgetPaused, openSession, pauseExercise, recordSession, useData } from '../data/store.ts';
import { sliceBars, type Score } from '../music/tab.ts';
import { Icon } from '../ui/Icon.tsx';
import { MicGate } from '../ui/MicGate.tsx';
import { Reliability } from '../ui/Reliability.tsx';
import { useWakeLock } from '../ui/hooks.ts';

export interface RunRequest { title: string; goal?: string; tips?: string[]; activity: Activity; lessonId: string | null; score?: Score }
/** Deux demandes identiques partagent leur point de reprise. */
export const requestKey = (r: RunRequest): string => `${r.lessonId ?? 'libre'}:${r.title}`.slice(0, 110);

function render(a: Activity, p: ActivityProps, score?: Score): ReactNode {
  switch (a.kind) {
    case 'tune': return <MicGate mode="tuner"><Tuner onDone={p.onDone} /></MicGate>;
    case 'hunt': return <MicGate><Hunt pool={a.pool} count={a.count} {...p} /></MicGate>;
    case 'tab': return <MicGate><TabPlayer score={score ?? scoreById(a.score)} mode={a.mode} {...p} /></MicGate>;
    case 'ear': return <Ear mode={a.mode} intervals={a.intervals} count={a.count} {...p} />;
    case 'echo': return <MicGate><Echo pool={a.pool} length={a.length} count={a.count} {...p} /></MicGate>;
    case 'chord': return <MicGate><Chords chords={a.chords} rounds={a.rounds} {...p} /></MicGate>;
    case 'jam': return <MicGate><Jam root={a.root} scale={a.scale} notes={a.notes} {...p} /></MicGate>;
  }
}

/** Plein écran : présentation, exercice, bilan. */
export function Runner({ request, onClose, onRun }: { request: RunRequest; onClose: () => void; onRun: (r: RunRequest) => void }) {
  const { settings, paused } = useData();
  const key = requestKey(request);
  // Le point de reprise est lu une fois, à l'ouverture.
  const [saved] = useState<Paused | null>(() => paused.find((p) => p.key === key) ?? null);
  const [resume, setResume] = useState<ProgressPoint | null>(null);
  const [stage, setStage] = useState<'intro' | 'play' | 'result'>(request.tips || saved ? 'intro' : 'play');
  const run = useRef({ session: '', elapsed: 0, point: null as ProgressPoint | null });
  const [attempt, setAttempt] = useState(0);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [outcome, setOutcome] = useState<{ o: Outcome; stars: number } | null>(null);
  const wake = useWakeLock(settings.wakeLock);

  useEffect(() => {
    if (stage === 'play' && !run.current.session) run.current.session = openSession();
    return () => engine.stopSounds();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const begin = (from: Paused | null = null): void => {
    void engine.unlock(); // geste indispensable à Safari, même pour les exercices sans micro
    const point = from ? (from.state as ProgressPoint) : null;
    run.current = { session: openSession(from?.session), elapsed: from?.elapsedMs ?? 0, point };
    setResume(point);
    if (!from) void forgetPaused(key);
    setStartedAt(Date.now());
    setOutcome(null);
    setAttempt((n) => n + 1);
    setStage('play');
  };
  const done = (o: Outcome): void => {
    run.current.point = null;
    void forgetPaused(key);
    void recordSession({ kind: request.activity.kind, lessonId: request.lessonId, accuracy: o.accuracy, notes: o.notes, startedAt: startedAt - run.current.elapsed, durationMs: Date.now() - startedAt + run.current.elapsed, timing: o.timing ?? null, session: run.current.session, errors: o.errors })
      .then((stars) => { setOutcome({ o, stars }); setStage('result'); });
  };
  /** Quitter ou être interrompu ne perd rien. Le point de reprise est écrit à chaque étape, car une coupure ne prévient pas. */
  const savePoint = (): void => {
    const { point, session, elapsed } = run.current;
    if (!point || !session) return;
    void pauseExercise({ key, ts: Date.now(), session, startedAt: startedAt - elapsed, elapsedMs: Date.now() - startedAt + elapsed, request, done: point.done, total: point.total, state: point });
  };
  const keep = useRef<() => void>(() => undefined);
  keep.current = () => {
    const { point, session, elapsed } = run.current;
    if (stage !== 'play' || !point || !session) return;
    const durationMs = Date.now() - startedAt + elapsed, judged = point.done - point.unclear;
    savePoint();
    void recordSession({ kind: request.activity.kind, lessonId: request.lessonId, accuracy: judged > 0 ? Math.min(1, point.correct / judged) : 0, notes: point.done, startedAt: startedAt - elapsed, durationMs, session, completed: false });
  };
  useEffect(() => {
    const hidden = (): void => { if (document.visibilityState === 'hidden') keep.current(); };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  }, []);
  const close = (): void => { keep.current(); onClose(); };
  const props: ActivityProps = { onDone: done, onProgress: (p) => { run.current.point = p; savePoint(); }, resume, exercise: request.lessonId ?? undefined };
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
        <button className="round" onClick={close} aria-label="Quitter"><Icon name="close" /></button>
        <span>{request.title}</span>
        <div className="runner-side">
          {stage === 'play' && <Reliability />}
          {(wake === 'unsupported' || wake === 'refused') && <small>L’écran peut s’éteindre tout seul</small>}
        </div>
      </header>
      {stage === 'intro' && (
        <div className="intro">
          <h1>{request.title}</h1>
          <p className="goal">{request.goal}</p>
          <ul>{request.tips?.map((t) => <li key={t}>{t}</li>)}</ul>
          {saved && <p className="note">Tu t’étais arrêté à {saved.done} sur {saved.total}.</p>}
          <div className="controls">
            {saved && <button className="primary big" onClick={() => begin(saved)}>Reprendre</button>}
            <button className={saved ? 'big' : 'primary big'} onClick={() => begin()}>{saved ? 'Recommencer' : 'Commencer'}</button>
          </div>
        </div>
      )}
      {stage === 'play' && <div className="stage" key={attempt}>{render(request.activity, props, request.score)}</div>}
      {stage === 'result' && outcome && (
        <div className="result">
          <div className="stars" role="img" aria-label={`${outcome.stars} étoiles sur 3`}>
            {[1, 2, 3].map((n) => <span key={n} className={n <= outcome.stars ? 'won' : ''} style={{ animationDelay: `${n * 140}ms` }}><Icon name="star" size={96} fill /></span>)}
          </div>
          <h1>{outcome.o.creative ? 'C’est joué' : `${Math.round(outcome.o.accuracy * 100)} %`}</h1>
          <p className="goal">{outcome.o.summary}</p>
          {outcome.o.errors && outcome.o.errors.unclear > 0 && <p className="note">{outcome.o.errors.unclear === 1 ? 'Une note n’a' : `${outcome.o.errors.unclear} notes n’ont`} pas pu être jugée{outcome.o.errors.unclear > 1 ? 's' : ''} à cause du bruit : {outcome.o.errors.unclear > 1 ? 'elles ne comptent' : 'elle ne compte'} pas.</p>}
          {outcome.o.errors && outcome.o.errors.omissions + outcome.o.errors.insertions > 0 && <p className="note">{[[outcome.o.errors.omissions, 'oubliée'], [outcome.o.errors.substitutions, 'remplacée'], [outcome.o.errors.insertions, 'en trop']].filter(([n]) => n).map(([n, t]) => `${n} ${n === 1 ? 'note' : 'notes'} ${t}${Number(n) > 1 && t !== 'en trop' ? 's' : ''}`).join(', ')}.</p>}
          {outcome.o.timing && <p className="note">En rythme : {Math.abs(outcome.o.timing.meanMs) < 15 ? 'bien calé' : `${Math.abs(outcome.o.timing.meanMs).toFixed(0)} ms ${outcome.o.timing.meanMs < 0 ? 'en avance' : 'en retard'}`} en moyenne, régularité ±{outcome.o.timing.spreadMs.toFixed(0)} ms.</p>}
          <div className="controls">
            {outcome.o.weakBar && <button onClick={() => loop(outcome.o.weakBar!.bar)}><Icon name="replay" /> Travailler la mesure {outcome.o.weakBar.bar + 1}</button>}
            <button onClick={() => begin()}>Recommencer</button>
            {next && outcome.stars > 0
              ? <button className="primary" onClick={() => onRun({ ...next, lessonId: next.id })}>Suite : {next.title}</button>
              : <button className="primary" onClick={onClose}>Terminer</button>}
          </div>
        </div>
      )}
    </div>
  );
}
