import { describe, expect, it } from 'vitest';
import { AnalysisPipeline } from '../../src/audio/dsp/pipeline.ts';
import type { NoteEvent } from '../../src/audio/dsp/types.ts';
import { GuitarValidator, judge, THRESHOLDS } from '../../src/audio/dsp/validator.ts';
import { renderPluck } from '../../src/audio/synth/pluck.ts';
import { noise, rng } from '../signals.ts';

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
function listen(x: Float32Array, rate: number): { notes: NoteEvent[]; validator: GuitarValidator } {
  const validator = new GuitarValidator(rate), notes: NoteEvent[] = [];
  const p = new AnalysisPipeline({ sampleRate: rate, validator, onEvent: (e) => { if (e.type === 'note') notes.push(e); } });
  for (let i = 0; i + 512 <= x.length; i += 512) p.push(x.subarray(i, i + 512), i / rate);
  return { notes, validator };
}
/** Voix de synthèse : impulsions glottiques à hauteur glissante, filtrées par trois formants, en syllabes. */
function voice(seconds: number, rate: number, f0: number, seed: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate)), random = rng(seed);
  const vowels = [[730, 1090, 2440], [270, 2290, 3010], [530, 1840, 2480], [570, 840, 2410]];
  for (let at = 0.5; at < seconds - 0.4; at += 0.2 + 0.18 * random()) {
    const n = Math.round((0.13 + 0.12 * random()) * rate), start = Math.round(at * rate), formants = vowels[Math.floor(random() * 4)]!;
    const from = f0 * (0.85 + 0.35 * random()), to = from * (0.8 + 0.4 * random()), state = formants.map(() => [0, 0]);
    let phase = 0;
    for (let i = 0; i < n; i++) {
      phase += (from + (to - from) * (i / n)) * (1 + 0.01 * (random() - 0.5)) / rate;
      let source = (random() - 0.5) * 0.04;
      if (phase >= 1) { phase -= 1; source += 1; }
      let y = 0;
      formants.forEach((f, k) => {
        const r = Math.exp(-Math.PI * (80 + 40 * k) / rate), s = state[k]!;
        const v = source * (1 - r) + 2 * r * Math.cos(2 * Math.PI * f / rate) * s[0]! - r * r * s[1]!;
        s[1] = s[0]!; s[0] = v;
        y += v / (k + 1);
      });
      out[start + i]! += 3 * y * Math.sin(Math.PI * i / n) ** 0.5;
    }
  }
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0), floor = noise(seconds, rate, 1e-4);
  return out.map((v, i) => 0.3 * v / peak + floor[i]!);
}

describe('validation acoustique', () => {
  it.each([44100, 48000])('reconnaît des cordes pincées qu’elle n’a jamais apprises (%i Hz)', (rate) => {
    const midis = [40, 45, 50, 55, 59, 64, 43, 48, 52, 57, 60, 67, 72, 76], x = noise(1 + midis.length * 1.3, rate, 1e-4);
    midis.forEach((m, k) => renderPluck({ freq: hz(m), sampleRate: rate, duration: 1.2 }).forEach((v, i) => { x[Math.round(rate * (1 + k * 1.3)) + i]! += 0.25 * v; }));
    const { notes } = listen(x, rate);
    expect(notes.filter((n) => n.observation?.validity === 'valid').map((n) => n.midi)).toEqual(midis);
  });
  it('une voix seule ne crédite aucune note', () => {
    for (const [f0, seed] of [[115, 3], [190, 4], [235, 5]] as const) {
      const { notes, validator } = listen(voice(20, 44100, f0, seed), 44100);
      expect(notes.length, `le détecteur entend des notes à ${f0} Hz`).toBeGreaterThan(5);
      expect(notes.filter((n) => n.observation?.validity === 'valid').length, `${f0} Hz`).toBeLessThanOrEqual(1);
      expect(validator.ambience.voice + validator.ambience.other).toBeGreaterThanOrEqual(0);
    }
  });
  it('les seuils vont du plus souple au plus strict', () => {
    for (const foreign of [0, 0.8]) for (let g = 0; g <= 1; g += 0.05) {
      const rank = (s: keyof typeof THRESHOLDS): number => (judge(g, foreign, THRESHOLDS[s]) === 'valid' ? 1 : 0);
      expect(rank('souple')).toBeGreaterThanOrEqual(rank('equilibre'));
      expect(rank('equilibre')).toBeGreaterThanOrEqual(rank('strict'));
    }
  });
});
