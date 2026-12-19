import { AnalysisPipeline, type AnalysisMode } from './dsp/pipeline.ts';
import type { AnalysisEvent, PitchFrame } from './dsp/types.ts';

export type WorkerInput =
  | { type: 'init'; sampleRate: number; mode: AnalysisMode; port?: MessagePort }
  | { type: 'mode'; mode: AnalysisMode }
  | { type: 'reset' }
  | { type: 'audio'; samples: Float32Array; time: number };
export type WorkerOutput =
  | { type: 'frame'; frame: PitchFrame; peak: number; cpuMs: number }
  | { type: 'event'; event: AnalysisEvent };

const scope = self as unknown as DedicatedWorkerGlobalScope;
let pipeline: AnalysisPipeline | null = null;
let sampleRate = 48000;
let peak = 0, cpuMs = 0;
const send = (m: WorkerOutput): void => scope.postMessage(m);

function build(mode: AnalysisMode): void {
  pipeline = new AnalysisPipeline({
    sampleRate, mode,
    onFrame: (frame) => { send({ type: 'frame', frame, peak, cpuMs }); peak = 0; },
    onEvent: (event) => send({ type: 'event', event }),
  });
}
function audio(samples: Float32Array, time: number): void {
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]!));
  const t = performance.now();
  pipeline?.push(samples, time);
  cpuMs += 0.05 * (performance.now() - t - cpuMs);
}

scope.onmessage = (e: MessageEvent<WorkerInput>) => {
  const m = e.data;
  if (m.type === 'init') {
    sampleRate = m.sampleRate;
    build(m.mode);
    if (m.port) m.port.onmessage = (a: MessageEvent<{ samples: Float32Array; time: number }>) => audio(a.data.samples, a.data.time);
  } else if (m.type === 'mode') build(m.mode);
  else if (m.type === 'reset') pipeline?.reset();
  else audio(m.samples, m.time);
};
