/**
 * Jeu réel au micro (GuitarSet, solos). Évaluation limitée aux passages où l'annotation
 * indique une seule corde sonnante. Joueurs 00-02 : réglage. Joueurs 03-05 : validation.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AnalysisPipeline, type AnalysisMode } from '../src/audio/dsp/pipeline.ts';
import { McLeodDetector } from '../src/audio/dsp/pitch.ts';
import type { NoteEvent, PitchFrame } from '../src/audio/dsp/types.ts';
import { GuitarValidator } from '../src/audio/dsp/validator.ts';
import { readAudio } from './audio-io.ts';

const split = process.argv[2] ?? 'dev';
const mode = (process.argv[3] ?? 'play') as AnalysisMode;
/** VALIDATION=1 : ne garde que les notes validées comme guitare (chaîne complète de la V2). */
const validated = process.env.VALIDATION === '1';
const gain = 10 ** (Number(process.argv[4] ?? 0) / 20);
const ratio = Number(process.env.RATIO ?? 0) || undefined;
const dir = '.data/guitarset/solo';
/** L'annotation (capteur hexaphonique) retarde parfois de 50 ms et plus sur l'attaque au micro. */
const ONSET_SLACK = 0.12;
const players = split === 'dev' ? ['00', '01', '02'] : split === 'test' ? ['03', '04', '05'] : [split];
type Note = [start: number, duration: number, midi: number, string: number];

let n = 0, hit = 0, oct = 0, semi = 0, other = 0, miss = 0, spurious = 0, spuriousOct = 0, secs = 0;
let frames = 0, ok = 0, octF = 0, none = 0, gated = 0, unclear = 0, slow = 0, slowHit = 0, slowOct = 0, slowMiss = 0;
const causes = { gate: 0, pitch: 0, repeat: 0, tracker: 0 };
const latency: number[] = [], algo: number[] = [], onsetErr: number[] = [], cpu: number[] = [];
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json') && players.includes(f.slice(0, 2)))) {
  const notes = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Note[];
  const { sampleRate: sr, data } = readAudio(join(dir, file.replace('.json', '.wav')));
  const clip = gain === 1 ? data : data.map((v) => v * gain);
  const events: NoteEvent[] = [], fr: PitchFrame[] = [];
  const p = new AnalysisPipeline({
    sampleRate: sr, mode, validator: validated ? new GuitarValidator(sr) : undefined,
    tracker: process.env.TRACKER ? JSON.parse(process.env.TRACKER) : undefined,
    detector: ratio ? new McLeodDetector({ sampleRate: sr, windowSize: 2048, peakRatio: ratio }) : undefined,
    onFrame: (f) => fr.push(f), onEvent: (e) => { if (e.type === 'note' && (e.observation?.validity ?? 'valid') === 'valid') events.push(e); },
  });
  const t = performance.now();
  for (let i = 0; i < clip.length; i += 128) p.push(clip.subarray(i, i + 128), i / sr);
  cpu.push((performance.now() - t) / fr.length);
  secs += clip.length / sr;

  // Une lecture corrigée (revises) est remplacée par la suivante : l'application ne la pénalise pas.
  const superseded = new Set(events.filter((_, i) => events[i + 1]?.revises));
  const solo = notes.map((note, i) => {
    const [s, d] = note;
    const end = Math.min(s + d, notes[i + 1]?.[0] ?? Infinity);
    const alone = notes.every((m, j) => j === i || m[0] + m[1] <= s + 0.02 || m[0] >= s + 0.09);
    return { s, end, midi: note[2], alone: alone && end - s >= 0.09 };
  });
  for (const g of solo.filter((x) => x.alone)) {
    n++;
    const long = g.end - g.s >= 0.25;
    if (long) slow++;
    const near = events.filter((e) => e.confirmedTime > g.s && e.confirmedTime < Math.max(g.end, g.s + 0.15) + 0.04 && e.onsetTime > g.s - ONSET_SLACK && !superseded.has(e));
    const e = near.find((x) => Math.abs(x.midi + x.cents / 100 - g.midi) <= 0.6) ?? near[0];
    if (!e) {
      miss++;
      if (long) slowMiss++;
      const during = fr.filter((f) => f.time > g.s + 0.05 && f.time < g.end);
      const right = during.filter((f) => f.freq && Math.abs(f.midi - g.midi) < 0.6 && f.clarity > 0.85);
      if (during.some((f) => f.db < f.gateDb)) causes.gate++;
      else if (right.length < 3) causes.pitch++;
      else if (events.filter((x) => x.confirmedTime <= g.s + 0.02).at(-1)?.midi === Math.round(g.midi)) causes.repeat++;
      else causes.tracker++;
      continue;
    }
    const diff = e.midi + e.cents / 100 - g.midi;
    if (Math.abs(diff) <= 0.6) {
      hit++;
      if (long) slowHit++;
      latency.push(e.confirmedTime - g.s);
      if (!e.legato) { algo.push(e.confirmedTime - e.onsetTime); onsetErr.push(e.onsetTime - g.s); }
      if (near[0] !== e) { spurious++; if (Math.abs(near[0]!.midi - e.midi) % 12 === 0) spuriousOct++; }
    } else if (Math.abs(Math.abs(diff) % 12 - 0) < 0.6 || Math.abs(diff) % 12 > 11.4) { oct++; if (long) slowOct++; }
    else if (Math.abs(diff) < 1.6) semi++;
    else other++;
  }
  let k = 0;
  for (const f of fr) {
    while (k < notes.length && notes[k]![0] + notes[k]![1] < f.time - 2) k++;
    const on = notes.slice(k, k + 40).filter((m) => m[0] < f.time && m[0] + m[1] > f.time - 0.045);
    if (on.length !== 1 || f.time - on[0]![0] < 0.05 || f.time > on[0]![0] + on[0]![1]) continue;
    frames++;
    if (!f.freq || f.clarity < 0.85 || f.db < f.gateDb) { none++; if (f.db < f.gateDb) gated++; else unclear++; continue; }
    const d = f.midi - on[0]![2];
    if (Math.abs(d) <= 0.5) ok++;
    else if (Math.abs(d - 12 * Math.round(d / 12)) <= 0.5) octF++;
  }
}
const q = (a: number[], p: number): number => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)] ?? NaN;
const pct = (a: number, b: number): string => `${((100 * a) / b).toFixed(2)} %`;
console.log(`GuitarSet ${split}${validated ? ' avec validation' : ''}, mode ${mode}, gain ${process.argv[4] ?? 0} dB : ${n} notes isolées, ${(secs / 60).toFixed(0)} min
  notes justes ${pct(hit, n)} | octave ${pct(oct, n)} | demi-ton ${pct(semi, n)} | autre ${pct(other, n)} | manquées ${pct(miss, n)}
  dont notes >= 250 ms (n=${slow}) : justes ${pct(slowHit, slow)} | octave ${pct(slowOct, slow)} | manquées ${pct(slowMiss, slow)}
  fausse note juste avant la bonne ${pct(spurious, n)} (dont octave ${pct(spuriousOct, n)})
  trames justes ${pct(ok, frames)} | octave ${pct(octF, frames)} | sans estimation ${pct(none, frames)} : niveau ${pct(gated, frames)}, périodicité ${pct(unclear, frames)} (n=${frames})
  causes des notes manquées : sous le seuil ${causes.gate}, hauteur illisible ${causes.pitch}, répétition sans attaque vue ${causes.repeat}, suivi ${causes.tracker}
  attaque détectée->note confirmée : médiane ${(q(algo, 0.5) * 1000).toFixed(0)} ms, p95 ${(q(algo, 0.95) * 1000).toFixed(0)} ms
  annotation->note confirmée : médiane ${(q(latency, 0.5) * 1000).toFixed(0)} ms, p95 ${(q(latency, 0.95) * 1000).toFixed(0)} ms | erreur d'attaque médiane ${(q(onsetErr, 0.5) * 1000).toFixed(1)} ms, p5 ${(q(onsetErr, 0.05) * 1000).toFixed(0)}, p95 ${(q(onsetErr, 0.95) * 1000).toFixed(0)}
  calcul : ${(q(cpu, 0.5) * 1000).toFixed(0)} µs par trame de 11,6 ms`);
