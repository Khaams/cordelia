import { readFileSync } from 'node:fs';

export interface Clip { sampleRate: number; data: Float32Array }

/** Lecture WAV / AIFF PCM, mixés en mono. */
export function readAudio(path: string): Clip {
  const b = readFileSync(path);
  const id = b.toString('latin1', 0, 4);
  if (id === 'RIFF') return readWav(b);
  if (id === 'FORM') return readAiff(b);
  throw new Error(`format inconnu : ${path}`);
}

function decode(b: Buffer, start: number, bytes: number, channels: number, bits: number, le: boolean, float = false): Float32Array {
  const size = bits / 8, frames = Math.floor(bytes / size / channels);
  const out = new Float32Array(frames), max = 2 ** (bits - 1);
  for (let i = 0; i < frames; i++) {
    let s = 0;
    for (let c = 0; c < channels; c++) {
      const p = start + (i * channels + c) * size;
      s += float ? b.readFloatLE(p) * max : le ? b.readIntLE(p, size) : b.readIntBE(p, size);
    }
    out[i] = s / channels / max;
  }
  return out;
}

function readWav(b: Buffer): Clip {
  let p = 12, channels = 1, bits = 16, sampleRate = 44100, float = false;
  while (p + 8 <= b.length) {
    const id = b.toString('latin1', p, p + 4), size = b.readUInt32LE(p + 4);
    if (id === 'fmt ') {
      float = b.readUInt16LE(p + 8) === 3;
      channels = b.readUInt16LE(p + 10);
      sampleRate = b.readUInt32LE(p + 12);
      bits = b.readUInt16LE(p + 22);
    } else if (id === 'data') {
      return { sampleRate, data: decode(b, p + 8, Math.min(size, b.length - p - 8), channels, bits, true, float) };
    }
    p += 8 + size + (size & 1);
  }
  throw new Error('WAV sans données');
}

function readAiff(b: Buffer): Clip {
  let p = 12, channels = 1, bits = 16, sampleRate = 44100;
  while (p + 8 <= b.length) {
    const id = b.toString('latin1', p, p + 4), size = b.readUInt32BE(p + 4);
    if (id === 'COMM') {
      channels = b.readUInt16BE(p + 8);
      bits = b.readUInt16BE(p + 14);
      const exp = b.readUInt16BE(p + 16) & 0x7fff;
      sampleRate = Number(b.readBigUInt64BE(p + 18)) * 2 ** (exp - 16383 - 63);
    } else if (id === 'SSND') {
      const off = b.readUInt32BE(p + 8);
      return { sampleRate, data: decode(b, p + 16 + off, Math.min(size - 8, b.length - p - 16), channels, bits, false) };
    }
    p += 8 + size + (size & 1);
  }
  throw new Error('AIFF sans données');
}

/** Décimation par 2 (FIR sinc fenêtré, 63 coefficients) : 96 kHz -> 48 kHz, fréquence réelle d'un iPad. */
export function decimate2(c: Clip): Clip {
  const L = 31, h = new Float32Array(2 * L + 1);
  for (let i = -L; i <= L; i++) {
    const s = i === 0 ? 0.46 : Math.sin(Math.PI * 0.46 * i) / (Math.PI * i);
    h[i + L] = s * (0.54 + 0.46 * Math.cos((Math.PI * i) / L));
  }
  const out = new Float32Array(c.data.length >> 1);
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    for (let k = -L; k <= L; k++) s += h[k + L]! * (c.data[2 * i + k] ?? 0);
    out[i] = s;
  }
  return { sampleRate: c.sampleRate / 2, data: out };
}

export function writeWav(c: Clip): Buffer {
  const b = Buffer.alloc(44 + c.data.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + c.data.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(c.sampleRate, 24); b.writeUInt32LE(c.sampleRate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(c.data.length * 2, 40);
  c.data.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return b;
}

/** Rééchantillonnage quelconque par sinus cardinal fenêtré (24 coefficients de chaque côté, 512 phases). */
export function resample(c: Clip, rate: number): Clip {
  if (c.sampleRate === rate) return c;
  const ratio = c.sampleRate / rate, cut = Math.min(1, 1 / ratio) * 0.95, L = 24, P = 512;
  const table = new Float32Array((P + 1) * 2 * L);
  for (let p = 0; p <= P; p++) for (let k = 0; k < 2 * L; k++) {
    const t = k - L + 1 - p / P, x = Math.PI * t * cut;
    table[p * 2 * L + k] = Math.abs(t) >= L ? 0 : cut * (x === 0 ? 1 : Math.sin(x) / x) * (0.5 + 0.5 * Math.cos((Math.PI * t) / L));
  }
  const out = new Float32Array(Math.floor(c.data.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const at = i * ratio, n = Math.floor(at), row = Math.round((at - n) * P) * 2 * L;
    let s = 0;
    for (let k = 0; k < 2 * L; k++) s += (c.data[n + k - L + 1] ?? 0) * table[row + k]!;
    out[i] = s;
  }
  return { sampleRate: rate, data: out };
}
