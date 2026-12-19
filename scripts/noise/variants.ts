import { existsSync, readFileSync } from 'node:fs';
import { FEATURES } from '../../src/audio/dsp/activity.ts';
import type { ObservationValidator } from '../../src/audio/dsp/types.ts';
import { GuitarValidator, origin, THRESHOLDS, type ActivityModel, type ValidatorOptions } from '../../src/audio/dsp/validator.ts';
import { RATE } from './scenes.ts';

const F = Object.fromEntries(FEATURES.map((f, i) => [f, i])) as Record<(typeof FEATURES)[number], number>;
/** Règles physiques seules : attaque franche, hauteur immobile, décroissance, harmoniques nets. */
export const rules = (x: Float32Array): number => 1 / (1 + Math.exp(-(
  1.2 * (2.2 - x[F.spread]!) + 0.8 * (1.2 - x[F.jitter]!) + 0.12 * (x[F.rise]! - 10) - 0.35 * (x[F.regrowth]! - 1.5)
  + 1.2 * (x[F.peakiness]! - 1.5) + 12 * (x[F.clarity]! - 0.95) - 0.6 * x[F.legato]!)));
const measures = '.data/noise/results/model-mesures.json';
const model = (): ActivityModel => { if (!existsSync(measures)) throw new Error('lancer d’abord train.ts export'); return JSON.parse(readFileSync(measures, 'utf8')) as ActivityModel; };
const chain = (o: ValidatorOptions = {}): (() => ObservationValidator) => () => new GuitarValidator(RATE, o);

/** Chaînes comparées par le banc. `v1` est celle de la première version publiée. */
export const VARIANTS: Record<string, () => ObservationValidator> = {
  v1: () => ({ reset: () => undefined, push: (_, __, events) => events }),
  'A-regles': chain({ score: (x) => { const g = rules(x); return { guitar: g, voice: 1 - g, other: 0 }; } }),
  'B-mesures': () => { const m = model(); return chain({ score: (x) => origin(x, m) })(); },
  'C-hybride': chain(),
  'C-sans-contexte': chain({ thresholds: { accept: 0.6, reject: 0.2 } }),
  'C-immediat': chain({ hold: 0 }),
  'C-souple': chain({ thresholds: THRESHOLDS.souple }),
  'C-strict': chain({ thresholds: THRESHOLDS.strict }),
};
