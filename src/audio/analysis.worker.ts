import { AnalysisPipeline, type AnalysisMode } from './dsp/pipeline.ts';
import type { AnalysisEvent, PitchFrame } from './dsp/types.ts';
import { GuitarValidator, THRESHOLDS, type Sensitivity } from './dsp/validator.ts';

export type WorkerInput =
  | { type: 'init'; sampleRate: number; mode: AnalysisMode; sensitivity: Sensitivity; port?: MessagePort }
  | { type: 'sensitivity'; sensitivity: Sensitivity }
  | { type: 'mode'; mode: AnalysisMode }
  | { type: 'reset' }
  | { type: 'audio'; samples: Float32Array; time: number };
export type WorkerOutput =
  | { type: 'frame'; frame: PitchFrame; peak: number; cpuMs: number; ambience: Ambience }
  | { type: 'event'; event: AnalysisEvent };

/** Présence récente d'une voix, d'un autre son étranger (0 à 1). */
export interface Ambience { voice: number; other: number }

const scope = self as unknown as DedicatedWorkerGlobalScope;
let pipeline: AnalysisPipeline | null = null;
let validator: GuitarValidator | null = null;
let sensitivity: Sensitivity = 'equilibre';
let sampleRate = 48000;
let peak = 0, cpuMs = 0;
const send = (m: WorkerOutput): void => scope.postMessage(m);

function build(mode: AnalysisMode): void {
  // L'accordeur lit les trames, pas les notes : la validation n'y sert à rien.
  validator = mode === 'play' ? new GuitarValidator(sampleRate, { thresholds: THRESHOLDS[sensitivity] }) : null;
  pipeline = new AnalysisPipeline({
    sampleRate, mode, validator: validator ?? undefined,
    onFrame: (frame) => { send({ type: 'frame', frame, peak, cpuMs, ambience: validator?.ambience ?? { voice: 0, other: 0 } }); peak = 0; },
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
    sensitivity = m.sensitivity;
    build(m.mode);
    if (m.port) m.port.onmessage = (a: MessageEvent<{ samples: Float32Array; time: number }>) => audio(a.data.samples, a.data.time);
  } else if (m.type === 'mode') build(m.mode);
  else if (m.type === 'sensitivity') { sensitivity = m.sensitivity; validator?.setThresholds(THRESHOLDS[sensitivity]); }
  else if (m.type === 'reset') pipeline?.reset();
  else audio(m.samples, m.time);
};
