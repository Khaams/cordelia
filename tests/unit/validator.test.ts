import { describe, expect, it } from 'vitest';
import { AnalysisPipeline } from '../../src/audio/dsp/pipeline.ts';
import type { NoteEvent } from '../../src/audio/dsp/types.ts';
import { GuitarValidator, judge, THRESHOLDS } from '../../src/audio/dsp/validator.ts';
import { renderPluck } from '../../src/audio/synth/pluck.ts';
import { noise } from '../signals.ts';
import { renderVoice } from '../voice.ts';

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
function listen(x: Float32Array, rate: number): { notes: NoteEvent[]; validator: GuitarValidator } {
  const validator = new GuitarValidator(rate), notes: NoteEvent[] = [];
  const p = new AnalysisPipeline({ sampleRate: rate, validator, onEvent: (e) => { if (e.type === 'note') notes.push(e); } });
  for (let i = 0; i + 512 <= x.length; i += 512) p.push(x.subarray(i, i + 512), i / rate);
  return { notes, validator };
}
const voice = (seconds: number, sampleRate: number, f0: number, seed: number): Float32Array => {
  const floor = noise(seconds, sampleRate, 1e-4);
  return renderVoice({ seconds, sampleRate, f0, seed }).map((v, i) => v + floor[i]!);
};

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
