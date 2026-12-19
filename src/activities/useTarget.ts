import { useEffect, useRef } from 'react';
import { engine } from '../audio/engine.ts';
import type { NoteEvent } from '../audio/dsp/types.ts';
import type { AcousticSummary } from '../practice/attempts.ts';
import { TargetJudge } from '../practice/evaluators.ts';
import { useLatest } from '../ui/hooks.ts';

/** Résumé acoustique consigné avec la tentative. */
export function summarize(e: NoteEvent, ignored: number): AcousticSummary {
  const o = e.observation, round = (v: number | undefined): number | undefined => (v === undefined ? undefined : Math.round(v * 100) / 100);
  return { validity: o?.validity ?? 'valid', guitar: round(o?.guitarConfidence), speech: round(o?.speechConfidence), snrDb: o?.estimatedSnrDb === undefined ? undefined : Math.round(o.estimatedSnrDb), ignored };
}

/** Branche un TargetJudge sur le micro. `key` change à chaque nouvelle cible, même si la note est identique. */
export function useTarget(midi: number | null, key: number, on: { hit: (e: NoteEvent, ms: number, heard: AcousticSummary, credited: boolean) => void; wrong: (e: NoteEvent, ms: number, heard: AcousticSummary) => void }): void {
  const judge = useRef(new TargetJudge());
  const handlers = useLatest(on);
  const lastHit = useRef(-Infinity);
  const since = useRef(0);
  const ignored = useRef(0);
  useEffect(() => {
    if (midi === null) return;
    // La cible précédente peut encore résonner : seule une attaque postérieure compte.
    judge.current.arm(midi, lastHit.current + 0.045);
    since.current = performance.now();
    ignored.current = 0;
    const handle = (v: ReturnType<TargetJudge['note']>): void => {
      if (!v) return;
      if (v.kind === 'ignored') { ignored.current++; return; }
      const ms = performance.now() - since.current, heard = summarize(v.event, ignored.current);
      if (v.kind === 'wrong') { handlers.current.wrong(v.event, ms, heard); return; }
      lastHit.current = v.event.onsetTime;
      handlers.current.hit(v.event, ms, heard, v.credited);
    };
    const off = engine.onObservation((e) => handle(judge.current.note(e)));
    const timer = setInterval(() => handle(judge.current.tick(engine.now)), 60);
    return () => { off(); clearInterval(timer); };
  }, [midi, key, handlers]);
}
