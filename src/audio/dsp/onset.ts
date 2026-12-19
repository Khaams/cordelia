import { FFT } from './fft.ts';

/**
 * Détecteur d'attaques par flux spectral log-compressé, à seuil adaptatif (médiane glissante).
 * La compression est recalée sur le niveau de crête récent : le réglage ne dépend pas du gain du micro.
 */
export class OnsetDetector {
  readonly windowSize: number;
  private readonly fft: FFT;
  private readonly hann: Float32Array;
  private readonly re: Float32Array;
  private readonly im: Float32Array;
  private mag: Float32Array;
  private prev: Float32Array;
  private readonly lo: number;
  private readonly hi: number;
  private ref = 1e-4;
  private readonly refDecay: number;
  private readonly history: number[] = [];
  private readonly historyLength: number;
  private last = [0, 0];
  private primed = false;

  constructor(sampleRate: number, hop: number) {
    const n = sampleRate > 70000 ? 2048 : 1024; // environ 21 ms
    this.windowSize = n;
    this.fft = new FFT(n);
    this.hann = Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    this.re = new Float32Array(n);
    this.im = new Float32Array(n);
    this.mag = new Float32Array(n / 2 + 1);
    this.prev = new Float32Array(n / 2 + 1);
    this.lo = Math.max(1, Math.round((60 * n) / sampleRate));
    this.hi = Math.min(n / 2, Math.round((5000 * n) / sampleRate));
    this.refDecay = 10 ** ((-6 * hop) / sampleRate / 20); // -6 dB/s
    this.historyLength = Math.round((0.35 * sampleRate) / hop);
  }

  /** Spectre d'amplitude de la dernière trame. */
  get magnitude(): Float32Array { return this.prev; }

  reset(): void {
    this.primed = false;
    this.history.length = 0;
    this.last = [0, 0];
    this.ref = 1e-4;
  }

  /** @returns force de l'attaque (> 1 = au-dessus du seuil), 0 sinon. */
  process(x: Float32Array): number {
    const { re, im, hann } = this;
    for (let i = 0; i < this.windowSize; i++) {
      re[i] = x[i]! * hann[i]!;
      im[i] = 0;
    }
    this.fft.forward(re, im);
    let peak = 0;
    for (let k = this.lo; k <= this.hi; k++) {
      const m = Math.hypot(re[k]!, im[k]!) / (this.windowSize / 4);
      this.mag[k] = m;
      if (m > peak) peak = m;
    }
    this.ref = Math.max(peak, this.ref * this.refDecay, 1e-5);
    const g = 60 / this.ref;
    let flux = 0;
    for (let k = this.lo; k <= this.hi; k++) {
      const d = Math.log1p(g * this.mag[k]!) - Math.log1p(g * this.prev[k]!);
      if (d > 0) flux += d;
    }
    flux /= this.hi - this.lo + 1;
    const swap = this.prev;
    this.prev = this.mag;
    this.mag = swap;
    if (!this.primed) {
      this.primed = true;
      return 0;
    }
    const sorted = [...this.history].sort((a, b) => a - b);
    const median = sorted.length ? sorted[sorted.length >> 1]! : 0;
    const threshold = 0.1 + 1.6 * median;
    // Front montant : on déclenche dès le dépassement, sans attendre le maximum (latence minimale).
    const rising = flux > this.last[1]! && flux > this.last[0]!;
    this.history.push(flux);
    if (this.history.length > this.historyLength) this.history.shift();
    this.last = [this.last[1]!, flux];
    return rising && flux > threshold ? flux / threshold : 0;
  }
}
