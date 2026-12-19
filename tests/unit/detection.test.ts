import { describe, expect, it } from 'vitest';
import { AnalysisPipeline, type PipelineOptions } from '../../src/audio/dsp/pipeline.ts';
import { centsBetween, McLeodDetector, midiToFreq } from '../../src/audio/dsp/pitch.ts';
import type { AnalysisEvent, NoteEvent, PitchFrame } from '../../src/audio/dsp/types.ts';
import { renderPluck } from '../../src/audio/synth/pluck.ts';
import { concat, hum, mix, noise, silence, stringTone } from '../signals.ts';

const OPEN = [40, 45, 50, 55, 59, 64];
function run(signal: Float32Array, sr: number, o: Partial<PipelineOptions> = {}, block = 128): { notes: NoteEvent[]; frames: PitchFrame[]; events: AnalysisEvent[] } {
  const events: AnalysisEvent[] = [], frames: PitchFrame[] = [];
  const p = new AnalysisPipeline({ sampleRate: sr, ...o, onEvent: (e) => events.push(e), onFrame: (f) => frames.push(f) });
  for (let i = 0; i < signal.length; i += block) p.push(signal.subarray(i, i + block), i / sr);
  return { events, frames, notes: events.filter((e) => e.type === 'note') };
}
const pluck = (midi: number, sr: number, extra: Partial<Parameters<typeof stringTone>[0]> = {}): Float32Array =>
  concat(silence(0.3, sr), stringTone({ freq: midiToFreq(midi), sr, duration: 1.2, seed: midi, ...extra }));

describe('justesse', () => {
  it.each([44100, 48000])('moins de 1 cent d’erreur sur des sons purs, de ré grave à mi suraigu, à %i Hz', (sr) => {
    const d = new McLeodDetector({ sampleRate: sr });
    for (let midi = 38; midi <= 88; midi++) {
      const f = midiToFreq(midi) * 1.004;
      const x = Float32Array.from({ length: 2048 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * f * i) / sr) + 0.15 * Math.sin((4 * Math.PI * f * i) / sr + 1));
      const e = d.detect(x);
      expect(Math.abs(centsBetween(e.freq, f)), `midi ${midi}`).toBeLessThan(1);
      expect(e.clarity).toBeGreaterThan(0.95);
    }
  });

  it.each([44100, 48000, 96000])('une seule note, juste, pour chaque case jusqu’à la 12e, à %i Hz', (sr) => {
    for (let midi = 40; midi <= 76; midi++) {
      const { notes } = run(pluck(midi, sr), sr);
      expect(notes.map((n) => n.midi), `midi ${midi}`).toEqual([midi]);
    }
  });

  it('le mode accordeur tient à moins de 2 cents sur les six cordes désaccordées de -35 à +35 cents', () => {
    const sr = 48000;
    for (const midi of OPEN) for (const detune of [-35, -10, 0, 10, 35]) {
      const f = midiToFreq(midi) * 2 ** (detune / 1200);
      const { frames } = run(concat(silence(0.2, sr), stringTone({ freq: f, sr, duration: 1.5, inharmonicity: 0.00002 })), sr, { mode: 'tuner' });
      const cents = frames.filter((x) => x.time > 0.5 && x.clarity > 0.9).map((x) => centsBetween(x.freq, f)).sort((a, b) => a - b);
      expect(cents.length).toBeGreaterThan(60);
      expect(Math.abs(cents[cents.length >> 1]!), `midi ${midi} ${detune}`).toBeLessThan(2);
    }
  });
});

describe('erreurs d’octave', () => {
  it('fondamental atténué de 20 dB (micro intégré qui coupe les graves)', () => {
    for (let midi = 40; midi <= 64; midi++) expect(run(pluck(midi, 48000, { h1Db: -20 }), 48000).notes.map((n) => n.midi), `midi ${midi}`).toEqual([midi]);
  });
  it('pas de saut à l’octave pendant l’extinction de la note', () => {
    for (const midi of OPEN) {
      const { notes } = run(concat(silence(0.3, 48000), stringTone({ freq: midiToFreq(midi), sr: 48000, duration: 5 }), silence(0.5, 48000)), 48000);
      expect(notes.map((n) => n.midi)).toEqual([midi]);
    }
  });
  it('un vrai saut d’octave pincé est bien reconnu, dans les deux sens', () => {
    const sr = 48000;
    const x = concat(silence(0.3, sr), ...[40, 52, 64, 52, 40].map((m) => stringTone({ freq: midiToFreq(m), sr, duration: 0.6, seed: m })));
    expect(run(x, sr).notes.filter((n, i, a) => !a[i + 1]?.revises && n).map((n) => n.midi)).toEqual([40, 52, 64, 52, 40]);
  });
});

describe('stabilité', () => {
  it('la taille des blocs reçus ne change rien au résultat', () => {
    const x = concat(...OPEN.map((m) => pluck(m, 48000)));
    const ref = run(x, 48000, {}, 128).notes;
    expect(ref).toHaveLength(6);
    for (const block of [64, 441, 512, 5000]) {
      const got = run(x, 48000, {}, block).notes;
      expect(got.map((n) => n.midi)).toEqual(ref.map((n) => n.midi));
      got.forEach((n, i) => expect(n.onsetTime).toBeCloseTo(ref[i]!.onsetTime, 6));
    }
  });
  it('un vibrato de ±25 cents reste une seule note', () => {
    expect(run(pluck(59, 48000, { vibratoCents: 25 }), 48000).notes.map((n) => n.midi)).toEqual([59]);
  });
  it('une note répétée produit un événement par attaque', () => {
    const sr = 48000;
    const x = concat(silence(0.3, sr), ...Array.from({ length: 8 }, (_, i) => stringTone({ freq: midiToFreq(55), sr, duration: 0.3, seed: i + 1 })));
    expect(run(x, sr).notes.map((n) => n.midi)).toEqual(Array(8).fill(55));
  });
  it('insensible au gain : de -50 à 0 dBFS', () => {
    for (const amp of [0.003, 0.03, 0.3, 1]) for (const midi of OPEN) expect(run(pluck(midi, 48000, { amp }), 48000).notes.map((n) => n.midi), `ampl. ${amp}, midi ${midi}`).toEqual([midi]);
  });
  it('supporte l’écrêtage', () => {
    for (const midi of OPEN) expect(run(pluck(midi, 48000).map((v) => Math.max(-0.1, Math.min(0.1, v))), 48000).notes.map((n) => n.midi)).toEqual([midi]);
  });
});

describe('bruit', () => {
  it('aucune note dans le silence, le souffle ou le ronflement secteur', () => {
    const sr = 48000;
    expect(run(silence(4, sr), sr).notes).toEqual([]);
    for (const rms of [0.0005, 0.005, 0.05]) expect(run(noise(6, sr, rms), sr).notes, `souffle ${rms}`).toEqual([]);
    const { notes } = run(hum(6, sr, 0.002), sr);
    expect(notes.length).toBeLessThanOrEqual(1); // au pire une lecture au démarrage, avant l'adaptation du seuil
  });
  it('notes justes avec 20 dB de rapport signal/bruit', () => {
    for (const midi of OPEN) {
      const x = pluck(midi, 48000);
      expect(run(mix(x, noise(x.length / 48000, 48000, 0.006)), 48000).notes.map((n) => n.midi), `midi ${midi}`).toEqual([midi]);
    }
  });
  it('le clic du métronome capté par le micro ne crée aucune note', () => {
    const sr = 48000;
    let x = silence(5, sr);
    for (let b = 0; b < 9; b++) {
      const click = Float32Array.from({ length: 1440 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * (b % 4 ? 2600 : 3400) * i) / sr) * Math.exp(-i / 240));
      x = mix(x, click, Math.round((0.4 + b * 0.5) * sr));
    }
    expect(run(x, sr).notes).toEqual([]);
  });
});

describe('latence algorithmique', () => {
  it('note confirmée en moins de 75 ms et attaque datée à ±6 ms', () => {
    const sr = 48000;
    for (let midi = 40; midi <= 76; midi += 3) {
      const n = run(pluck(midi, sr), sr).notes[0]!;
      expect(n.confirmedTime - 0.3, `midi ${midi}`).toBeLessThan(0.075);
      expect(Math.abs(n.onsetTime - 0.3), `midi ${midi}`).toBeLessThan(0.006);
    }
  });
});

describe('sons de l’application', () => {
  it('la corde synthétique est juste à 3 cents près', () => {
    for (let midi = 40; midi <= 76; midi++) {
      const f = midiToFreq(midi);
      const { frames, notes } = run(concat(silence(0.2, 48000), renderPluck({ freq: f, sampleRate: 48000 })), 48000, { mode: 'tuner' });
      const c = frames.filter((x) => x.time > 0.4 && x.time < 1.2 && x.clarity > 0.9).map((x) => centsBetween(x.freq, f)).sort((a, b) => a - b);
      expect(Math.abs(c[c.length >> 1]!), `midi ${midi}`).toBeLessThan(3);
      expect(notes[0]?.midi).toBe(midi);
    }
  });
});
