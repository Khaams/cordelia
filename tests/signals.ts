/**
 * Signaux de test, indépendants du synthétiseur de l'application. Corde additive avec
 * inharmonicité, décroissance plus rapide des aigus, bruit d'attaque : les traits qui
 * provoquent les erreurs d'octave sur une vraie guitare.
 */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export interface StringTone { freq: number; sr: number; duration: number; amp?: number; /** Gain du fondamental (dB). */ h1Db?: number; inharmonicity?: number; partials?: number; seed?: number; vibratoCents?: number; pluckNoise?: number }

export function stringTone(o: StringTone): Float32Array {
  const { freq, sr, duration, amp = 0.25, h1Db = 0, inharmonicity = 0.00006, partials = 12, seed = 1, vibratoCents = 0, pluckNoise = 0.15 } = o;
  const n = Math.round(duration * sr), out = new Float32Array(n), random = rng(seed);
  for (let h = 1; h <= partials; h++) {
    const f = h * freq * Math.sqrt((1 + inharmonicity * h * h) / (1 + inharmonicity));
    if (f > sr * 0.45) break;
    const gain = (h === 1 ? 10 ** (h1Db / 20) : 1) * Math.abs(Math.sin(Math.PI * h * 0.18)) / h ** 0.9;
    const decay = 0.9 + 0.55 * h;
    let phase = random() * 2 * Math.PI;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      phase += (2 * Math.PI * f * 2 ** ((vibratoCents / 1200) * Math.sin(2 * Math.PI * 5 * t))) / sr;
      out[i]! += gain * Math.exp(-decay * t) * Math.sin(phase);
    }
  }
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9);
  const burst = Math.round(0.006 * sr);
  for (let i = 0; i < n; i++) {
    out[i] = (amp * out[i]!) / peak * Math.min(1, i / (0.0015 * sr)) + (i < burst ? amp * pluckNoise * (random() * 2 - 1) * (1 - i / burst) : 0);
  }
  return out;
}

export const silence = (seconds: number, sr: number): Float32Array => new Float32Array(Math.round(seconds * sr));
export function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
export function mix(a: Float32Array, b: Float32Array, at = 0): Float32Array {
  const out = Float32Array.from(a);
  for (let i = 0; i < b.length && at + i < out.length; i++) out[at + i]! += b[i]!;
  return out;
}
export function noise(seconds: number, sr: number, rms: number, seed = 9): Float32Array {
  const r = rng(seed), out = silence(seconds, sr);
  for (let i = 0; i < out.length; i++) out[i] = rms * Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
  return out;
}
export function hum(seconds: number, sr: number, rms: number): Float32Array {
  const out = silence(seconds, sr);
  for (let i = 0; i < out.length; i++) {
    const t = (2 * Math.PI * 50 * i) / sr;
    out[i] = rms * (Math.sin(t) + 0.6 * Math.sin(2 * t) + 0.3 * Math.sin(3 * t));
  }
  return out;
}
