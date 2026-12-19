/**
 * Banc de robustesse au bruit.
 *   node scripts/noise/bench.ts <dev|test> [variante,variante...]
 * La détection, commune à toutes les variantes, n'est calculée qu'une fois par scène.
 *
 * Deux lectures de chaque scène :
 *  - détection : événements appariés un à un aux notes annotées ;
 *  - jugement : ce que l'application en ferait (note juste créditée, fausse note reprochée).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { AnalysisPipeline } from '../../src/audio/dsp/pipeline.ts';
import type { NoteEvent } from '../../src/audio/dsp/types.ts';
import { TargetJudge } from '../../src/practice/evaluators.ts';
import { match } from './match.ts';
import { build, RATE, rng, specs, type Scene, type SceneSpec, type Split } from './scenes.ts';
import { VARIANTS } from './variants.ts';

export interface Row {
  kind: SceneSpec['kind']; parasite: string; snr: number; group: string; minutes: number;
  /** Notes jouées seules, et parmi elles celles retrouvées. */
  notes: number; found: number;
  /** Notes retrouvées par le détecteur mais écartées par la validation (abstention). */
  withheld: number;
  accepted: number; right: number; substitutions: number; insertions: number;
  hits: number; wrongs: number; asked: number;
  latency: number[]; cpuMs: number; frames: number;
  /** [confiance, juste ?] de chaque événement, pour la courbe couverture / risque. */
  scored: Array<[number, 0 | 1 | 2]>;
}

/** Notes demandées quand personne ne joue : toutes celles de la première position. */
const ASKED = [40, 41, 43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67];

function run(spec: SceneSpec, names: readonly string[]): Record<string, Row> {
  const scene = build(spec), chains = names.map((n) => VARIANTS[n]!()), events = names.map((): NoteEvent[] => []);
  let frames = 0;
  const all = new AnalysisPipeline({ sampleRate: RATE, onFrame: () => frames++, validator: {
    reset: () => undefined,
    push: (frame, analysis, found) => {
      chains.forEach((c, k) => { for (const e of c.push(frame, analysis, found.map((x) => ({ ...x })))) if (e.type === 'note') events[k]!.push(e); });
      return [];
    },
  } });
  const t0 = performance.now();
  for (let i = 0; i < scene.audio.length; i += 512) all.push(scene.audio.subarray(i, i + 512), i / RATE);
  const cpuMs = performance.now() - t0;
  return Object.fromEntries(names.map((n, k) => [n, assess(scene, events[k]!, cpuMs, frames)]));
}

function assess(spec: Scene, events: NoteEvent[], cpuMs: number, frames: number): Row {
  const scene = spec;
  const final = events.filter((_, i) => !events[i + 1]?.revises); // une lecture corrigée est remplacée par la suivante
  const ok = (e: NoteEvent): boolean => (e.observation?.validity ?? 'valid') === 'valid';
  const heard = final.map((e) => ({ at: e.onsetTime, pitch: e.midi + e.cents / 100 }));
  const all = match(scene.truth, heard);
  const kept = final.filter(ok), keptHeard = kept.map((e) => ({ at: e.onsetTime, pitch: e.midi + e.cents / 100 }));
  const m = match(scene.truth, keptHeard);
  const alone = scene.truth.map((t, i) => (t.alone ? i : -1)).filter((i) => i >= 0);
  const found = alone.filter((i) => m.truth[i]! >= 0);

  // Jugement, comme dans un exercice en mode attente : la cible est la note réellement jouée, ou une note tirée au sort.
  const judge = new TargetJudge(), random = rng(`cible ${spec.source}`);
  let hits = 0, wrongs = 0, asked = 0;
  const pending = events.filter(ok);
  if ((spec.kind === 'exercice' || spec.kind === 'vif')) {
    scene.truth.forEach((t, i) => {
      asked++;
      // L'annotation retarde parfois de 60 ms et plus sur l'attaque captée par le micro.
      const from = t.s - 0.12, until = (scene.truth[i + 1]?.s ?? scene.audio.length / RATE) - 0.12;
      judge.arm(Math.round(t.midi), i ? from : 0);
      let hit = false;
      for (const e of pending) {
        if (hit || e.onsetTime < from || e.onsetTime >= until) continue;
        for (const v of [judge.tick(e.confirmedTime), judge.note(e)]) { if (v?.kind === 'hit') hit = true; else if (v) wrongs++; }
      }
      if (!hit && judge.tick(until)) wrongs++;
      if (hit) hits++;
    });
  } else if (spec.kind === 'seul') {
    judge.arm(ASKED[Math.floor(random() * ASKED.length)]!, 0);
    for (const e of pending) for (const v of [judge.tick(e.confirmedTime), judge.note(e)]) {
      if (v?.kind === 'hit') { hits++; judge.arm(ASKED[Math.floor(random() * ASKED.length)]!, e.onsetTime + 0.045); } else if (v) wrongs++;
    }
  }
  return {
    kind: spec.kind, parasite: spec.parasite ?? 'aucun', snr: spec.snr, group: spec.group, minutes: scene.audio.length / RATE / 60,
    notes: alone.length, found: found.length, withheld: alone.filter((i) => m.truth[i]! < 0 && all.truth[i]! >= 0).length,
    accepted: kept.length, right: m.heard.filter((h) => h === 'juste').length,
    substitutions: m.heard.filter((h) => h === 'substitution').length, insertions: m.heard.filter((h) => h === 'insertion').length,
    hits, wrongs, asked,
    latency: found.map((i) => { const e = kept[m.truth[i]!]!; return Math.round((e.confirmedTime - e.onsetTime) * 1000); }),
    cpuMs, frames,
    scored: final.map((e, j) => [Math.round((e.observation?.guitarConfidence ?? 1) * 1000) / 1000, all.heard[j] === 'juste' ? 1 : all.heard[j] === 'substitution' ? 2 : 0]),
  };
}

if (!isMainThread) {
  const { list, names } = workerData as { list: SceneSpec[]; names: string[] };
  for (const s of list) parentPort!.postMessage(run(s, names));
} else {
  const [split = 'dev', wanted] = process.argv.slice(2) as [Split, string | undefined], names = wanted?.split(',') ?? Object.keys(VARIANTS);
  const all = specs(split), n = Math.min(16, Math.max(2, availableParallelism() - 6)), rows: Array<Record<string, Row>> = [], started = performance.now();
  const sources = [...new Set(all.map((x) => x.source))]; // une source reste dans le même fil : le fichier n'est lu qu'une fois
  await Promise.all(Array.from({ length: n }, (_, k) => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { names, list: all.filter((s) => sources.indexOf(s.source) % n === k) } });
    w.on('message', (r: Record<string, Row>) => rows.push(r)).on('error', reject).on('exit', () => resolve());
  })));
  if (rows.length !== all.length) throw new Error(`${rows.length} scènes traitées sur ${all.length}`);
  mkdirSync('.data/noise/results', { recursive: true });
  for (const v of names) writeFileSync(`.data/noise/results/${split}-${v}.json`, JSON.stringify(rows.map((r) => r[v]!)));
  console.log(`${split} : ${rows.length} scènes, ${rows.reduce((a, r) => a + r[names[0]!]!.minutes, 0).toFixed(0)} min de son, ${((performance.now() - started) / 1000).toFixed(0)} s de calcul`);
  console.log((await import('./report.ts')).compare(Object.fromEntries(names.map((v) => [v, rows.map((r) => r[v]!)]))));
}
