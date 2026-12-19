import { engine } from './engine.ts';

export type Voice = 'click' | 'accent' | 'kick' | 'snare' | 'hat' | 'bass';
let noiseBuffer: AudioBuffer | null = null;

function envelope(ctx: AudioContext, at: number, peak: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(peak, at);
  g.gain.exponentialRampToValueAtTime(0.0008, at + decay);
  return g;
}
function tone(at: number, from: number, to: number, peak: number, decay: number, type: OscillatorType = 'sine'): void {
  const ctx = engine.context, out = engine.output;
  if (!ctx || !out) return;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, at);
  if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + decay * 0.6);
  o.connect(envelope(ctx, at, peak, decay)).connect(out);
  o.start(at);
  o.stop(at + decay + 0.02);
  engine.track(o);
}
function burst(at: number, highpass: number, peak: number, decay: number): void {
  const ctx = engine.context, out = engine.output;
  if (!ctx || !out) return;
  if (!noiseBuffer || noiseBuffer.sampleRate !== ctx.sampleRate) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer;
  const f = ctx.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = highpass;
  s.connect(f).connect(envelope(ctx, at, peak, decay)).connect(out);
  s.start(at);
  s.stop(at + decay + 0.02);
  engine.track(s);
}

/** Percussions entièrement synthétisées. Les clics sont au-dessus de 2,5 kHz, hors de portée du détecteur de notes. */
export function hit(voice: Voice, at: number, gain = 1): void {
  if (voice === 'click') tone(at, 2600, 2600, 0.28 * gain, 0.035);
  else if (voice === 'accent') tone(at, 3400, 3400, 0.4 * gain, 0.045);
  else if (voice === 'kick') tone(at, 150, 44, 0.9 * gain, 0.22);
  else if (voice === 'snare') { burst(at, 1400, 0.35 * gain, 0.14); tone(at, 210, 160, 0.25 * gain, 0.09, 'triangle'); }
  else if (voice === 'hat') burst(at, 7500, 0.16 * gain, 0.05);
}

/** Motifs sur 16 doubles-croches. */
export interface Groove { id: string; name: string; kick: number[]; snare: number[]; hat: number[] }
export const GROOVES: readonly Groove[] = [
  { id: 'simple', name: 'Pas à pas', kick: [0, 8], snare: [4, 12], hat: [0, 4, 8, 12] },
  { id: 'rock', name: 'Rock', kick: [0, 7, 8], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14] },
  { id: 'ballade', name: 'Ballade', kick: [0, 10], snare: [8], hat: [0, 4, 8, 12, 14] },
  { id: 'funk', name: 'Funk', kick: [0, 3, 10], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14, 15] },
];
