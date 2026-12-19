import { FFT } from './fft.ts';
import type { FrameAnalysis, PitchFrame } from './types.ts';

/** Noms des mesures, dans l'ordre du vecteur fourni au classifieur. */
export const FEATURES = [
  'jitter', 'drift', 'spread', 'grid', 'clarity', 'clarityMin', 'rise', 'attackTime', 'decay', 'regrowth', 'onset', 'legato',
  'preVoiced', 'preGlide', 'preNotes', 'snr', 'harmonicity', 'brightness', 'subharmonic', 'peakiness', 'high', 'levelSpread', 'elapsed', 'voicedShare',
] as const;
/** Empreinte temps-fréquence : énergie de 20 bandes, de 0,6 s avant l'attaque à 0,16 s après (s). */
export const PATCH_TIMES = [-0.6, -0.4, -0.25, -0.15, -0.08, -0.03, 0.015, 0.04, 0.065, 0.09, 0.12, 0.16] as const;
export const BANDS = 20;
/** Taille du vecteur fourni au classifieur. */
export const INPUTS = FEATURES.length + BANDS * PATCH_TIMES.length;

interface Past extends PitchFrame { strength: number; bands: Float32Array }
const mean = (a: readonly number[]): number => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const median = (a: readonly number[]): number => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1]! : 0; };
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const HISTORY = 1.6;

/**
 * Décrit ce qui distingue une corde pincée d'une voix, d'un bruit ou d'un autre instrument :
 * une attaque franche, une hauteur immobile, une décroissance continue, des harmoniques nets.
 * Une voix glisse en hauteur, enfle et se module plusieurs fois par seconde.
 */
export class ActivityFeatures {
  private readonly past: Past[] = [];
  private readonly notes: number[] = [];
  /** Deux résolutions : 46 ms, et 93 ms pour séparer les harmoniques des cordes graves. */
  private readonly sizes: ReadonlyArray<{ fft: FFT; hann: Float32Array; re: Float32Array; im: Float32Array }>;
  private readonly sampleRate: number;

  /** Limites des bandes (Hz), espacées selon l'oreille de 80 à 4800 Hz. */
  private readonly edges = Array.from({ length: BANDS + 1 }, (_, i) => 80 * 60 ** (i / BANDS));

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
    const scale = sampleRate > 70000 ? 2 : 1;
    this.sizes = [2048 * scale, 4096 * scale].map((n) => ({
      fft: new FFT(n), hann: Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)), re: new Float32Array(n), im: new Float32Array(n),
    }));
  }
  reset(): void { this.past.length = 0; this.notes.length = 0; }

  frame(f: PitchFrame, a: FrameAnalysis): void {
    const bands = new Float32Array(BANDS), { magnitude, binHz } = a;
    for (let b = 0; b < BANDS; b++) {
      const lo = this.edges[b]! / binHz, hi = this.edges[b + 1]! / binHz, from = Math.max(1, Math.round(lo)), to = Math.max(from + 1, Math.round(hi));
      let e = 0;
      for (let k = from; k < to; k++) e += magnitude[k]! ** 2;
      bands[b] = 10 * Math.log10(e / (to - from) + 1e-12);
    }
    this.past.push({ ...f, strength: a.strength, bands });
    while (this.past.length && f.time - this.past[0]!.time > HISTORY) this.past.shift();
  }
  /** Une note vient d'être proposée : la densité récente de notes est un indice de parole. */
  noted(time: number): void {
    this.notes.push(time);
    while (this.notes.length && time - this.notes[0]! > 2) this.notes.shift();
  }

  onsetStrength(onset: number): number { return Math.max(0, ...this.past.filter((f) => Math.abs(f.time - onset) < 0.04).map((f) => f.strength)); }

  /** Mesures sur la note apparue à `onset`, avec tout ce qui a été entendu jusqu'à maintenant. */
  describe(onset: number, midi: number, legato: boolean, window: Float32Array): Float32Array {
    const out = new Float32Array(INPUTS);
    out.set(this.measure(onset, midi, legato, window));
    this.patch(onset, out);
    return out;
  }

  /** Niveaux relatifs au plus fort de l'empreinte : le gain du micro n'y change rien. */
  private patch(onset: number, out: Float32Array): void {
    const { past } = this;
    let i = 0, top = -120;
    const slices = PATCH_TIMES.map((t) => {
      while (i + 1 < past.length && past[i + 1]!.time <= onset + t + 0.006) i++;
      const s = past[i]!.bands;
      for (const v of s) if (v > top) top = v;
      return s;
    });
    slices.forEach((s, k) => s.forEach((v, b) => { out[FEATURES.length + k * BANDS + b] = Math.max(-3, (v - top) / 20); }));
  }

  private measure(onset: number, midi: number, legato: boolean, window: Float32Array): Float32Array {
    const { past } = this, now = past[past.length - 1]!;
    const voiced = (f: Past): boolean => f.freq > 0 && f.clarity > 0.8;
    const since = past.filter((f) => f.time >= onset), before = past.filter((f) => f.time < onset - 0.005 && f.time > onset - 0.6);
    const run = since.filter((f) => voiced(f) && Math.abs(f.midi - midi) < 1.2);
    const pitches = run.map((f) => f.midi), centre = median(pitches.slice(-8));

    let jitter = 0, steps = 0;
    for (let i = 1; i < run.length; i++) if (run[i]!.time - run[i - 1]!.time < 0.03) { jitter += Math.abs(run[i]!.midi - run[i - 1]!.midi); steps++; }
    const t0 = mean(run.map((f) => f.time)), m0 = mean(pitches);
    let num = 0, den = 0;
    for (const f of run) { num += (f.time - t0) * (f.midi - m0); den += (f.time - t0) ** 2; }

    const just = past.filter((f) => f.time < onset - 0.005 && f.time > onset - 0.07);
    const floor = just.length ? mean(just.map((f) => f.db)) : now.gateDb - 6;
    let top = -120, topAt = onset, regrowth = 0, low = 0;
    for (const f of since) {
      if (f.db > top) { top = f.db; topAt = f.time; low = f.db; regrowth = 0; } else if (f.db < low) low = f.db;
      else regrowth = Math.max(regrowth, f.db - low);
    }
    const context = past.filter((f) => f.time < onset && f.time > onset - 1.2);
    let glide = 0, glides = 0;
    for (let i = 1; i < context.length; i++) {
      const a = context[i - 1]!, b = context[i]!;
      if (a.clarity > 0.75 && b.clarity > 0.75 && a.db > a.gateDb && b.db > b.gateDb && Math.abs(a.midi - b.midi) < 1.5) { glide += Math.abs(a.midi - b.midi); glides++; }
    }
    const levels = before.map((f) => f.db), l0 = mean(levels);
    const s = this.spectrum(window, 440 * 2 ** ((centre - 69) / 12));
    return Float32Array.of(
      Math.log(0.5 + 100 * (steps ? jitter / steps : 0.5)),
      Math.log(1 + Math.abs(den > 1e-9 ? (10 * num) / den : 0)), // cents par milliseconde, compressés
      Math.log(1 + 100 * (pitches.length ? Math.max(...pitches) - Math.min(...pitches) : 1)),
      Math.abs(centre - Math.round(centre)) * 100,
      median(run.map((f) => f.clarity)), run.length ? Math.min(...run.map((f) => f.clarity)) : 0,
      clamp(top - floor, -10, 45), clamp((topAt - onset) * 1000, 0, 250),
      clamp(now.db - top, -40, 0), clamp(regrowth, 0, 20),
      Math.log1p(this.onsetStrength(onset)),
      legato ? 1 : 0,
      before.length ? before.filter((f) => voiced(f) && f.db > f.gateDb).length / before.length : 0,
      Math.log(0.5 + 100 * (glides ? glide / glides : 0)),
      this.notes.length, clamp(now.db - now.gateDb, -5, 50),
      ...s,
      levels.length ? Math.sqrt(mean(levels.map((v) => (v - l0) ** 2))) : 0,
      now.time - onset, since.length ? run.length / since.length : 0,
    );
  }

  private spectrum(x: Float32Array, f0: number): number[] {
    const { fft, re, im, hann } = this.sizes[f0 < 165 ? 1 : 0]!, n = hann.length, offset = x.length - n, bin = this.sampleRate / n;
    for (let i = 0; i < n; i++) { re[i] = x[offset + i]! * hann[i]!; im[i] = 0; }
    fft.forward(re, im);
    const lo = Math.ceil(60 / bin), hi = Math.floor(4800 / bin), p = new Float32Array(hi + 2);
    let total = 1e-12, centroid = 0, high = 0, sub = 0, comb = 0;
    for (let k = lo; k <= hi; k++) {
      const e = re[k]! * re[k]! + im[k]! * im[k]!, f = k * bin, h = f / f0;
      p[k] = e;
      total += e;
      centroid += e * f;
      if (f > 2000) high += e;
      if (h < 0.75) sub += e;
      if (h > 0.7 && Math.abs(h - Math.round(h)) * f0 < 1.6 * bin) comb += e;
    }
    // Netteté des harmoniques : sommet comparé au creux qui les sépare. Une hauteur qui glisse étale les rangs élevés.
    let sharp = 0, count = 0;
    for (let h = 2; h <= 12 && (h + 0.5) * f0 < 4500; h++) {
      const c = Math.round((h * f0) / bin), r = Math.max(1, Math.round((0.22 * f0) / bin)), v = Math.round(((h + 0.5) * f0) / bin);
      let peak = 0, valley = 0;
      for (let k = c - r; k <= c + r; k++) peak = Math.max(peak, p[k] ?? 0);
      for (let k = v - 1; k <= v + 1; k++) valley += (p[k] ?? 0) / 3;
      sharp += Math.log10((peak + 1e-12 * total) / (valley + 1e-12 * total));
      count++;
    }
    return [comb / total, Math.log2(centroid / total / f0), Math.log10(sub / total + 1e-5), count ? sharp / count : 0, Math.log10(high / total + 1e-6)];
  }
}
