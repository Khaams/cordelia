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

function decode(b: Buffer, start: number, bytes: number, channels: number, bits: number, le: boolean): Float32Array {
  const size = bits / 8, frames = Math.floor(bytes / size / channels);
  const out = new Float32Array(frames), max = 2 ** (bits - 1);
  for (let i = 0; i < frames; i++) {
    let s = 0;
    for (let c = 0; c < channels; c++) {
      const p = start + (i * channels + c) * size;
      s += le ? b.readIntLE(p, size) : b.readIntBE(p, size);
    }
    out[i] = s / channels / max;
  }
  return out;
}

function readWav(b: Buffer): Clip {
  let p = 12, channels = 1, bits = 16, sampleRate = 44100;
  while (p + 8 <= b.length) {
    const id = b.toString('latin1', p, p + 4), size = b.readUInt32LE(p + 4);
    if (id === 'fmt ') {
      channels = b.readUInt16LE(p + 10);
      sampleRate = b.readUInt32LE(p + 12);
      bits = b.readUInt16LE(p + 22);
    } else if (id === 'data') {
      return { sampleRate, data: decode(b, p + 8, Math.min(size, b.length - p - 8), channels, bits, true) };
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
