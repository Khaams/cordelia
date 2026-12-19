import { FFT } from './fft.ts';
import type { MonophonicDetector, PitchEstimate } from './types.ts';

export interface McLeodOptions {
  sampleRate: number;
  windowSize?: number;
  minFreq?: number;
  maxFreq?: number;
  /** Fraction du pic maximal à partir de laquelle le premier pic est retenu. */
  peakRatio?: number;
}

/**
 * Détecteur monophonique fondé sur la NSDF de McLeod & Wyvill (2005), calculée par FFT.
 * Choisir le premier pic >= peakRatio * max limite les erreurs vers l'octave inférieure ; les sauts
 * vers un harmonique pendant l'extinction d'une corde sont filtrés plus loin, par `NoteTracker`.
 */
export class McLeodDetector implements MonophonicDetector {
  readonly windowSize: number;
  private readonly sampleRate: number;
  private readonly minLag: number;
  private readonly maxLag: number;
  private readonly peakRatio: number;
  private readonly fft: FFT;
  private readonly re: Float32Array;
  private readonly im: Float32Array;
  private readonly power: Float32Array;
  private readonly nsdf: Float32Array;

  constructor(o: McLeodOptions) {
    this.sampleRate = o.sampleRate;
    this.windowSize = o.windowSize ?? 2048;
    this.peakRatio = o.peakRatio ?? 0.9;
    this.minLag = Math.max(2, Math.floor(o.sampleRate / (o.maxFreq ?? 1400)));
    this.maxLag = Math.min(this.windowSize - 2, Math.ceil(o.sampleRate / (o.minFreq ?? 68)));
    let size = 2;
    while (size < this.windowSize + this.maxLag + 2) size <<= 1;
    this.fft = new FFT(size);
    this.re = new Float32Array(size);
    this.im = new Float32Array(size);
    this.power = new Float32Array(size / 2 + 1);
    this.nsdf = new Float32Array(this.maxLag + 2);
  }

  detect(x: Float32Array): PitchEstimate {
    const n = this.windowSize;
    if (x.length !== n) throw new Error(`fenêtre de ${x.length} échantillons, ${n} attendus`);
    const { re, im, nsdf, power } = this;
    let mean = 0;
    for (let i = 0; i < n; i++) mean += x[i]!;
    mean /= n;
    re.fill(0);
    im.fill(0);
    let energy = 0;
    for (let i = 0; i < n; i++) {
      const v = x[i]! - mean;
      re[i] = v;
      energy += v * v;
    }
    if (energy < 1e-9) return { freq: 0, clarity: 0 };

    const size = this.fft.size;
    this.fft.forward(re, im);
    for (let i = 0; i < size; i++) {
      const p = re[i]! * re[i]! + im[i]! * im[i]!;
      if (i <= size / 2) power[i] = p;
      re[i] = p;
      im[i] = 0;
    }
    this.fft.forward(re, im); // spectre de puissance réel et pair : FFT directe = inverse * size

    let m = 2 * energy;
    nsdf[0] = 1;
    for (let lag = 1; lag <= this.maxLag + 1; lag++) {
      const a = x[lag - 1]! - mean, b = x[n - lag]! - mean;
      m -= a * a + b * b;
      nsdf[lag] = m > 1e-12 ? (2 * re[lag]!) / size / m : 0;
    }

    // Pics clés : maximum local entre deux passages par zéro.
    let best = 0;
    let lag = 1;
    while (lag < this.maxLag && nsdf[lag]! > 0) lag++;
    const peaks: Array<[lag: number, value: number]> = [];
    while (lag < this.maxLag) {
      while (lag < this.maxLag && nsdf[lag]! <= 0) lag++;
      let pk = -1, pv = 0;
      while (lag <= this.maxLag && nsdf[lag]! > 0) {
        if (nsdf[lag]! > pv && nsdf[lag]! >= nsdf[lag - 1]! && nsdf[lag]! >= nsdf[lag + 1]!) {
          pv = nsdf[lag]!;
          pk = lag;
        }
        lag++;
      }
      if (pk >= this.minLag) {
        peaks.push(this.interpolate(pk));
        best = Math.max(best, pv);
      }
    }
    if (best <= 0) return { freq: 0, clarity: 0 };
    const chosen = peaks.find((p) => p[1] >= this.peakRatio * best)!;
    const [period, value] = chosen;
    return { freq: this.sampleRate / period, clarity: Math.min(1, value) };
  }

  private interpolate(i: number): [number, number] {
    const a = this.nsdf[i - 1]!, b = this.nsdf[i]!, c = this.nsdf[i + 1]!;
    const d = a - 2 * b + c;
    if (d >= 0) return [i, b];
    const shift = (0.5 * (a - c)) / d;
    return [i + shift, b - 0.25 * (a - c) * shift];
  }
}

export const freqToMidi = (f: number): number => 69 + 12 * Math.log2(f / 440);
export const midiToFreq = (m: number, a4 = 440): number => a4 * 2 ** ((m - 69) / 12);
export const centsBetween = (f: number, ref: number): number => 1200 * Math.log2(f / ref);
