/** Extrait, sur les scènes d'apprentissage, les mesures de chaque note proposée par le détecteur, avec son étiquette. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { ActivityFeatures } from '../../src/audio/dsp/activity.ts';
import { AnalysisPipeline } from '../../src/audio/dsp/pipeline.ts';
import type { AnalysisEvent, FrameAnalysis, NoteEvent, ObservationValidator, PitchFrame } from '../../src/audio/dsp/types.ts';
import { match } from './match.ts';
import { build, RATE, trainingSpecs } from './scenes.ts';

/** Délais (trames après confirmation) auxquels la note est décrite. */
export const DELAYS = [0, 3, 6];
export interface Sample { /** 1 = corde pincée. */ y: 0 | 1; fold: number; parasite: string; alone: boolean; midi: number; snr: number; x: number[][] }
export type Meta = Omit<Sample, 'x'>;

class Recorder implements ObservationValidator {
  readonly seen: Array<{ e: NoteEvent; x: number[][]; age: number }> = [];
  private readonly f = new ActivityFeatures(RATE);
  reset(): void { this.f.reset(); }
  push(frame: PitchFrame, a: FrameAnalysis, events: AnalysisEvent[]): AnalysisEvent[] {
    this.f.frame(frame, a);
    for (const e of events) if (e.type === 'note') {
      if (!e.revises) this.f.noted(frame.time);
      this.seen.push({ e, x: [], age: 0 });
    }
    for (const s of this.seen.slice(-4)) {
      if (s.x.length >= DELAYS.length) continue;
      if (DELAYS[s.x.length] === s.age) s.x.push([...this.f.describe(s.e.onsetTime, s.e.midi + s.e.cents / 100, s.e.legato, a.window)].map((v) => Math.round(v * 1e3) / 1e3));
      s.age++;
    }
    return events;
  }
}

const direct = process.argv[1]?.endsWith("dataset.ts");
if (!isMainThread && direct) {
  const list = workerData as ReturnType<typeof trainingSpecs>;
  // Notes que la même guitare déclenche sans parasite : un ornement non annoté n'est pas une voix.
  let own: NoteEvent[] = [];
  for (const spec of list) {
    const scene = build(spec), rec = new Recorder();
    const p = new AnalysisPipeline({ sampleRate: RATE, validator: rec });
    for (let i = 0; i < scene.audio.length; i += 512) p.push(scene.audio.subarray(i, i + 512), i / RATE);
    const kept = rec.seen.filter((s, i) => !rec.seen[i + 1]?.e.revises && s.x.length === DELAYS.length);
    if (spec.kind !== 'seul' && !spec.parasite) own = rec.seen.map((s) => s.e);
    const m = match(scene.truth, kept.map(({ e }) => ({ at: e.onsetTime, pitch: e.midi + e.cents / 100 })));
    const out: Sample[] = [];
    kept.forEach((s, j) => {
      const good = m.heard[j] === 'juste';
      if (!good && !spec.parasite) return; // ornement ou erreur de hauteur : c'est quand même une guitare, l'étiquette serait ambiguë
      if (!good && spec.kind !== 'seul' && scene.truth.some((t) => s.e.onsetTime > t.s - 0.03 && s.e.onsetTime < t.end && Math.abs(s.e.midi - t.midi) < 0.6)) return; // même corde réentendue
      if (!good && spec.kind !== 'seul' && own.some((e) => Math.abs(e.onsetTime - s.e.onsetTime) < 0.08 || (e.midi === s.e.midi && Math.abs(e.onsetTime - s.e.onsetTime) < 0.2))) return;
      out.push({ y: good ? 1 : 0, fold: spec.fold, parasite: spec.parasite ?? 'aucun', alone: spec.kind === 'seul', midi: s.e.midi, snr: Math.round(Math.min(99, spec.snr)), x: s.x });
    });
    parentPort!.postMessage(out);
  }
} else if (direct) {
  const all = trainingSpecs(), n = Math.min(16, Math.max(2, availableParallelism() - 6)), samples: Sample[] = [];
  const sources = [...new Set(all.map((s) => `${s.source} ${s.shift ?? 0}`))]; // une source et ses mélanges restent dans le même fil
  let scenes = 0;
  await Promise.all(Array.from({ length: n }, (_, k) => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: all.filter((s) => sources.indexOf(`${s.source} ${s.shift ?? 0}`) % n === k) });
    w.on('message', (s: Sample[]) => { samples.push(...s); scenes++; }).on('error', reject).on('exit', () => resolve());
  })));
  if (scenes !== all.length) throw new Error(`${scenes} scènes sur ${all.length}`);
  mkdirSync('.data/noise/results', { recursive: true });
  // Matrice binaire [note][délai][mesure], et une ligne de description par note.
  const size = samples[0]!.x[0]!.length, all32 = new Float32Array(samples.length * DELAYS.length * size);
  samples.forEach((s, i) => s.x.forEach((v, d) => all32.set(v, (i * DELAYS.length + d) * size)));
  writeFileSync('.data/noise/results/dataset.f32', new Uint8Array(all32.buffer));
  writeFileSync('.data/noise/results/dataset.meta.json', JSON.stringify(samples.map(({ x: _, ...m }) => m)));
  console.log(`${samples.length} notes : ${samples.filter((s) => s.y).length} cordes, ${samples.filter((s) => !s.y).length} parasites`);
  for (const p of ['aucun', 'voix', 'conversation', 'bruit', 'musique']) console.log(p.padEnd(14), [1, 0].map((y) => samples.filter((s) => s.parasite === p && s.y === y).length).join(' / '));
  console.log('cordes / parasites par registre', [[0, 47], [48, 59], [60, 71], [72, 127]].map(([a, b]) => [1, 0].map((y) => samples.filter((s) => s.y === y && s.midi >= a! && s.midi <= b!).length).join('/')).join('  '));
}
