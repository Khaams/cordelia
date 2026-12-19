import { useEffect, useRef } from 'react';
import { engine } from '../audio/engine.ts';
import type { NoteEvent } from '../audio/dsp/types.ts';
import { TargetJudge } from '../practice/evaluators.ts';
import { useLatest } from '../ui/hooks.ts';

/** Branche un TargetJudge sur le micro. `key` change à chaque nouvelle cible, même si la note est identique. */
export function useTarget(midi: number | null, key: number, on: { hit: (e: NoteEvent, ms: number) => void; wrong: (e: NoteEvent) => void }): void {
  const judge = useRef(new TargetJudge());
  const handlers = useLatest(on);
  const lastHit = useRef(-Infinity);
  const since = useRef(0);
  useEffect(() => {
    if (midi === null) return;
    // La cible précédente peut encore résonner : seule une attaque postérieure compte.
    judge.current.arm(midi, lastHit.current + 0.045);
    since.current = performance.now();
    const handle = (v: ReturnType<TargetJudge['note']>): void => {
      if (!v) return;
      if (v.kind === 'wrong') { handlers.current.wrong(v.event); return; }
      lastHit.current = v.event.onsetTime;
      handlers.current.hit(v.event, performance.now() - since.current);
    };
    const off = engine.onNote((e) => handle(judge.current.note(e)));
    const timer = setInterval(() => handle(judge.current.tick(engine.now)), 60);
    return () => { off(); clearInterval(timer); };
  }, [midi, key, handlers]);
}
