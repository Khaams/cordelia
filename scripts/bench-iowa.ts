/** Notes isolées réelles (University of Iowa MIS) : hauteur connue pour chaque attaque. */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { AnalysisPipeline, type AnalysisMode } from '../src/audio/dsp/pipeline.ts';
import { McLeodDetector } from '../src/audio/dsp/pitch.ts';
import type { AnalysisEvent, PitchFrame } from '../src/audio/dsp/types.ts';
import { GuitarValidator } from '../src/audio/dsp/validator.ts';
import { decimate2, readAudio } from './audio-io.ts';

const dir = process.argv[2] ?? '.data/iowa';
const mode = (process.argv[3] ?? 'play') as AnalysisMode;
const gain = 10 ** (Number(process.argv[4] ?? 0) / 20);
/** VALIDATION=1 : ne garde que les notes validées comme guitare (chaîne complète de la V2). */
const validated = process.env.VALIDATION === '1';
const ratio = Number(process.env.RATIO ?? 0) || undefined;
const verbose = process.argv.includes('-v');
if (!existsSync(dir)) throw new Error(`${dir} introuvable (voir docs/TESTS-AUDIO.md)`);

const NAMES: Record<string, number> = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const toMidi = (n: string): number => {
  const m = /^([A-G]b?)(\d)$/.exec(n)!;
  return NAMES[m[1]!]! + 12 * (Number(m[2]) + 1);
};

/** Les notes sont des extraits accolés, séparés par du silence numérique : découpage exact. */
function segment(x: Float32Array, sr: number, count: number): Array<[number, number]> {
  const hop = Math.round(sr * 0.005), level: number[] = [];
  for (let i = 0; i + hop <= x.length; i += hop) {
    let s = 0;
    for (let j = i; j < i + hop; j++) s += x[j]! * x[j]!;
    level.push(10 * Math.log10(s / hop + 1e-12));
  }
  const blocks: Array<[number, number]> = [];
  let start = -1;
  level.forEach((v, i) => {
    if (v > -100 && start < 0) start = i;
    if ((v <= -100 || i === level.length - 1) && start >= 0) {
      if (i - start > 100) blocks.push([start, i]);
      start = -1;
    }
  });
  if (blocks.length !== count) return [];
  // Attaque : première tranche à moins de 12 dB de la crête du début de note.
  return blocks.map(([a, b]) => {
    const top = Math.max(...level.slice(a, a + 60));
    let i = a;
    while (level[i]! < top - 12) i++;
    return [i * hop, b * hop];
  });
}

let notes = 0, right = 0, missed = 0, octave = 0, wrong = 0, extra = 0, frames = 0, good = 0, octFrames = 0, noEst = 0;
const latency: number[] = [], errors: number[] = [], jitter: number[] = [];
let skipped = 0;
for (const file of readdirSync(dir).filter((f) => f.endsWith('.mono.aif')).sort()) {
  const m = /sul([A-G])\.([A-G]b?\d)([A-G]b?\d)?/.exec(file);
  if (!m) { skipped++; continue; }
  const lo = toMidi(m[2]!), hi = toMidi(m[3] ?? m[2]!);
  let clip0 = readAudio(join(dir, file));
  if (clip0.sampleRate === 96000) clip0 = decimate2(clip0);
  const { sampleRate: sr, data } = clip0;
  const segs = segment(data, sr, hi - lo + 1);
  if (segs.length !== hi - lo + 1) {
    console.log(`  écarté (découpage ambigu) : ${file}`);
    skipped++;
    continue;
  }
  segs.forEach(([a, b], k) => {
    const truth = lo + k;
    const from = Math.max(0, a - Math.round(0.25 * sr));
    const clip = data.subarray(from, Math.min(b, a + 4 * sr)).map((v) => v * gain);
    const ev: AnalysisEvent[] = [], fr: PitchFrame[] = [];
    const p = new AnalysisPipeline({ sampleRate: sr, mode, validator: validated ? new GuitarValidator(sr) : undefined, detector: ratio ? new McLeodDetector({ sampleRate: sr, windowSize: mode === 'tuner' ? 4096 : 2048, peakRatio: ratio }) : undefined, onFrame: (f) => fr.push(f), onEvent: (e) => { if (e.type !== 'note' || (e.observation?.validity ?? 'valid') === 'valid') ev.push(e); } });
    p.push(clip, 0);
    const t0 = (a - from) / sr;
    notes++;
    const got = ev.filter((e) => e.type === 'note');
    const first = got[0];
    if (!first) missed++;
    else if (first.midi === truth) { right++; latency.push(first.confirmedTime - t0); }
    else { if ((first.midi - truth) % 12 === 0) octave++; else wrong++; }
    extra += got.slice(1).filter((e) => e.midi !== truth).length;
    if (verbose && (got.length !== 1 || first?.midi !== truth)) console.log(`  ${file} vérité ${truth} ->`, got.map((g) => `${g.midi}@${(g.onsetTime - t0).toFixed(2)}${g.legato ? 'L' : ''}`).join(' '));
    const steady = fr.filter((f) => f.time > t0 + 0.1 && f.time < t0 + 2.5 && f.db > f.gateDb);
    const cents: number[] = [];
    for (const f of steady) {
      frames++;
      if (f.clarity < 0.85 || !f.freq) noEst++;
      else {
        const d = f.midi - truth;
        if (Math.abs(d) < 0.5) { good++; cents.push(d * 100); }
        else if (Math.abs(d - 12 * Math.round(d / 12)) < 0.5) octFrames++;
      }
    }
    if (cents.length > 20) {
      const s = [...cents].sort((x, y) => x - y);
      errors.push(s[s.length >> 1]!);
      const diffs = cents.slice(1).map((c, i) => Math.abs(c - cents[i]!)).sort((x, y) => x - y);
      jitter.push(diffs[Math.floor(diffs.length * 0.95)]!);
    }
  });
}
const q = (a: number[], p: number): number => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] ?? NaN;
const pct = (n: number, d: number): string => `${((100 * n) / d).toFixed(2)} %`;
console.log(`Iowa${validated ? ' avec validation' : ''}, mode ${mode}, gain ${process.argv[4] ?? 0} dB : ${notes} notes (${skipped} fichiers ignorés)
  première note juste ${pct(right, notes)} | octave ${octave} | autre ${wrong} | manquée ${missed} | fausses notes ensuite ${extra}
  trames justes (0,1 à 2,5 s) ${pct(good, frames)} | octave ${pct(octFrames, frames)} | sans estimation ${pct(noEst, frames)} (n=${frames})
  latence attaque->note confirmée : médiane ${(1000 * q(latency, 0.5)).toFixed(0)} ms, p95 ${(1000 * q(latency, 0.95)).toFixed(0)} ms
  saut trame à trame p95 : médiane ${q(jitter, 0.5).toFixed(2)} cents, pire note ${q(jitter, 0.99).toFixed(2)} cents | accord de l'instrument : médiane ${q(errors, 0.5).toFixed(1)} cents`);
