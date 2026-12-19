import { useEffect, useRef, useState } from 'react';
import { engine } from '../audio/engine.ts';
import { saveSettings } from '../data/store.ts';
import { assessRoom, type Heard, type RoomReport, type RoomSample } from '../practice/room.ts';
import { useEngine, useObservation } from './hooks.ts';

type Step = 'quiet' | 'play' | 'speech' | 'both';
const TEXT: Record<Step, string> = {
  quiet: 'Ne joue pas et ne parle pas.',
  play: 'Joue huit notes, une à la fois, sur plusieurs cordes.',
  speech: 'Pose la guitare et parle normalement, comme à quelqu’un à côté de toi.',
  both: 'Rejoue huit notes pendant que quelqu’un parle, ou en parlant toi-même.',
};
/** Durée maximale de chaque étape (s). Les étapes jouées finissent dès que huit notes sont entendues. */
const LIMIT: Record<Step, number> = { quiet: 4, play: 25, speech: 20, both: 30 };
const NOTES = 8;

/** Réglage facultatif de l'écoute selon la pièce. La version complète sert aussi de test sur un vrai iPad. */
export function RoomCheck({ onReport }: { onReport?: (lines: string[]) => void }) {
  const { mic } = useEngine();
  const [plan, setPlan] = useState<Step[] | null>(null);
  const [at, setAt] = useState(0);
  const [progress, setProgress] = useState(0);
  const [report, setReport] = useState<RoomReport | null>(null);
  const heard = useRef<Record<Step, Heard[]>>({ quiet: [], play: [], speech: [], both: [] });
  const noise = useRef<number[]>([]);
  const peak = useRef(0);
  const step = plan?.[at] ?? null;

  useObservation((e) => {
    if (!step) return;
    const o = e.observation, list = heard.current[step];
    list.push({ validity: o?.validity ?? 'valid', guitar: o?.guitarConfidence ?? 1, snrDb: o?.estimatedSnrDb ?? 0 });
    if (step === 'play' || step === 'both') setProgress(list.filter((h) => h.validity !== 'non-instrumental').length / NOTES);
  }, step !== null);

  useEffect(() => {
    if (!step || !plan) return undefined;
    const started = performance.now(), timed = step === 'quiet' || step === 'speech';
    const next = (): void => {
      clearInterval(timer);
      if (at + 1 < plan.length) { setProgress(0); setAt(at + 1); return; }
      const h = heard.current, median = [...noise.current].sort((a, b) => a - b)[Math.floor(noise.current.length / 2)] ?? -90;
      const count = (l: Heard[], ok: boolean): number => l.filter((x) => (x.validity === 'valid') === ok).length;
      const sample: RoomSample = {
        noiseDb: median, falseQuiet: count(h.quiet, true), played: h.play, peak: peak.current,
        ...(plan.includes('speech') ? { speech: { seconds: LIMIT.speech, accepted: count(h.speech, true), rejected: count(h.speech, false) } } : {}),
        ...(plan.includes('both') ? { both: h.both } : {}),
      };
      const r = assessRoom(sample);
      setPlan(null);
      setReport(r);
      onReport?.(r.lines);
    };
    const timer = setInterval(() => {
      const elapsed = (performance.now() - started) / 1000, { frame, peak: p } = engine.latest;
      if (step === 'quiet' && frame) noise.current.push(frame.db);
      if (step === 'play') peak.current = Math.max(peak.current, p);
      if (timed) setProgress(elapsed / LIMIT[step]);
      // Laisse à la dernière note le temps d'être lue.
      if (elapsed >= LIMIT[step] || (!timed && heard.current[step].filter((x) => x.validity !== 'non-instrumental').length >= NOTES)) next();
    }, 50);
    return () => clearInterval(timer);
  }, [step, at, plan, onReport]);

  const start = (steps: Step[]): void => {
    heard.current = { quiet: [], play: [], speech: [], both: [] };
    noise.current = [];
    peak.current = 0;
    setReport(null);
    setProgress(0);
    setAt(0);
    setPlan(steps);
  };
  if (mic !== 'on') return <button className="primary" onClick={() => void engine.startMic()}>Activer le micro</button>;
  if (step && plan) {
    return (
      <div className="room" role="status">
        <strong>{at + 1} sur {plan.length}. {TEXT[step]}</strong>
        <div className="level"><i style={{ transform: `scaleX(${Math.min(1, progress)})` }} /></div>
        <button className="ghost" onClick={() => setPlan(null)}>Arrêter</button>
      </div>
    );
  }
  return (
    <div className="room">
      {report && (
        <div role="status">
          {report.lines.map((l) => <p key={l}>{l}.</p>)}
          {report.advice.map((l) => <p className="note" key={l}>{l}</p>)}
        </div>
      )}
      <div className="controls">
        {report && <button className="primary" onClick={() => { void saveSettings({ sensitivity: report.sensitivity }); setReport(null); }}>Utiliser ce réglage</button>}
        <button onClick={() => start(['quiet', 'play'])}>Réglage rapide, 30 secondes</button>
        <button onClick={() => start(['quiet', 'play', 'speech', 'both'])}>Test complet avec voix</button>
      </div>
    </div>
  );
}
