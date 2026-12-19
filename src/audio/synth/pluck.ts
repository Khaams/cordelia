/**
 * Corde pincée synthétique (Karplus-Strong avec accord fractionnaire passe-tout).
 * Sert aux sons de référence de l'application ; calculée localement, aucun échantillon externe.
 */
export interface PluckOptions { freq: number; sampleRate: number; duration?: number; brightness?: number; decay?: number; seed?: number }

export function renderPluck({ freq, sampleRate, duration = 1.8, brightness = 0.5, decay = 0.996, seed = 1 }: PluckOptions): Float32Array<ArrayBuffer> {
  const n = Math.floor(duration * sampleRate);
  const out = new Float32Array(n);
  // Retard total = ligne + filtre moyenneur (S/2) + passe-tout fractionnaire.
  const smooth = 0.5 - 0.35 * brightness;
  const period = sampleRate / freq - smooth;
  const len = Math.floor(period - 0.2);
  const frac = period - len;
  const ap = (1 - frac) / (1 + frac);
  const line = new Float32Array(len);
  let rnd = seed * 7919 + 17;
  let lp = 0, mean = 0;
  for (let i = 0; i < len; i++) {
    rnd = (rnd * 1103515245 + 12345) & 0x7fffffff;
    const white = (rnd / 0x3fffffff) - 1;
    lp += (0.25 + 0.6 * brightness) * (white - lp);
    line[i] = lp;
    mean += lp;
  }
  mean /= len;
  // Attaque au cinquième de la corde : creuse les harmoniques multiples de 5, comme un vrai pincement.
  const pick = Math.max(1, Math.round(len * 0.2));
  const excited = line.map((v, i) => v - mean - 0.8 * ((line[(i + len - pick) % len] ?? 0) - mean));
  const g = decay ** (110 / freq > 1 ? 1 : (110 / freq) ** 0.35);
  let p = 0, prev = 0, apX = 0, apY = 0, peak = 1e-6;
  for (let i = 0; i < n; i++) {
    const v = excited[p]!;
    const s = g * ((1 - smooth) * v + smooth * prev);
    prev = v;
    const y = ap * s + apX - ap * apY;
    apX = s;
    apY = y;
    excited[p] = y;
    if (++p === len) p = 0;
    out[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  const attack = Math.floor(0.002 * sampleRate), release = Math.floor(0.06 * sampleRate);
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / attack) * Math.min(1, (n - i) / release);
    out[i] = (out[i]! / peak) * 0.85 * env;
  }
  return out;
}
