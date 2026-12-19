/**
 * Compare les familles de détecteurs de guitare par validation croisée à groupes séparés (3 plis : ni guitariste,
 * ni locuteur, ni lieu, ni morceau commun entre apprentissage et contrôle), puis exporte le modèle retenu.
 *   node scripts/noise/train.ts            comparaison
 *   node scripts/noise/train.ts export     écrit src/audio/dsp/activity-model.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { FEATURES, INPUTS } from '../../src/audio/dsp/activity.ts';
import { DELAYS, type Meta } from './dataset.ts';
import { rng } from './scenes.ts';
import { rules } from './variants.ts';

const DL = DELAYS.length, M = FEATURES.length;
interface Config { name: string; from: number; to: number; hidden: number[]; epochs: number; decay: number; rules?: boolean }
const CONFIGS: Config[] = [
  { name: 'A  règles physiques', from: 0, to: M, hidden: [], epochs: 0, decay: 0, rules: true },
  { name: 'B1 logistique, mesures', from: 0, to: M, hidden: [], epochs: 25, decay: 1e-4 },
  { name: 'B2 perceptron, mesures', from: 0, to: M, hidden: [16], epochs: 30, decay: 3e-4 },
  { name: 'B3 perceptron, empreinte', from: M, to: INPUTS, hidden: [24], epochs: 24, decay: 1.5e-3 },
  { name: 'C  hybride mesures+empreinte', from: 0, to: INPUTS, hidden: [24], epochs: 24, decay: 1.5e-3 },
];
export const CHOSEN = CONFIGS[4]!;
export interface Model { mean: Float32Array; scale: Float32Array; layers: Array<{ w: Float32Array[]; b: Float32Array }> }
/** Trois classes : corde pincée, voix, autre son périodique (musique, machine). */
const CLASSES = 3;
const classOf = (m: Meta): number => (m.y ? 0 : m.parasite === 'voix' || m.parasite === 'conversation' ? 1 : 2);
const softmax = (z: Float32Array): Float32Array => { const top = Math.max(...z), e = z.map((v) => Math.exp(v - top)), s = e.reduce((a, b) => a + b, 0); return e.map((v) => v / s); };

export function forward(m: Model, x: Float32Array, from: number): Float32Array {
  let a = Float32Array.from(m.mean, (mu, i) => Math.max(-4, Math.min(4, (x[from + i]! - mu) * m.scale[i]!)));
  m.layers.forEach((l, k) => {
    a = Float32Array.from(l.b, (b, u) => { let s = b; const row = l.w[u]!; for (let j = 0; j < row.length; j++) s += row[j]! * a[j]!; return k === m.layers.length - 1 ? s : Math.tanh(s); });
  });
  return softmax(a);
}

const register = (midi: number): number => (midi < 48 ? 0 : midi < 60 ? 1 : midi < 72 ? 2 : 3);
/**
 * Poids : dans chaque registre, cordes et parasites pèsent autant. Sans cela le modèle apprend « grave = voix d'homme »
 * et rejette les cordes graves. Parmi les parasites, les voix comptent le plus : c'est la gêne observée en usage réel.
 */
function weights(meta: readonly Meta[], rows: readonly number[]): Float32Array {
  const key = (s: Meta): string => `${register(s.midi)}${s.y}${s.y ? '' : s.parasite}`, n = new Map<string, number>();
  for (const i of rows) n.set(key(meta[i]!), (n.get(key(meta[i]!)) ?? 0) + 1);
  const share: Record<string, number> = { voix: 0.21, conversation: 0.18, bruit: 0.01, musique: 0.1 }, zone = [0.22, 0.34, 0.3, 0.14];
  const out = new Float32Array(meta.length);
  for (const i of rows) { const m = meta[i]!; out[i] = Math.min(12, (zone[register(m.midi)]! * (m.y ? 0.5 : share[m.parasite]!) * rows.length) / n.get(key(m))!); }
  return out;
}

function fit(X: Float32Array, meta: readonly Meta[], rows: number[], c: Config, seed: string): Model {
  const random = rng(seed), gauss = (): number => Math.sqrt(-2 * Math.log(random() + 1e-12)) * Math.cos(2 * Math.PI * random());
  const D = c.to - c.from, mean = new Float32Array(D), scale = new Float32Array(D);
  const at = (i: number, d: number): number => (i * DL + d) * INPUTS + c.from;
  for (let k = 0; k < D; k++) {
    let s = 0, q = 0;
    for (const i of rows) { const v = X[at(i, 2) + k]!; s += v; q += v * v; }
    mean[k] = s / rows.length;
    scale[k] = 1 / (Math.sqrt(Math.max(0, q / rows.length - mean[k]! ** 2)) + 1e-3);
  }
  const w = weights(meta, rows), sizes = [D, ...c.hidden, CLASSES], L = sizes.length - 1;
  const zero = (): Array<{ w: Float32Array[]; b: Float32Array }> => sizes.slice(1).map((n, k) => ({ w: Array.from({ length: n }, () => new Float32Array(sizes[k]!)), b: new Float32Array(n) }));
  const layers = zero(), g = zero(), m1 = zero(), m2 = zero();
  layers.forEach((l, k) => l.w.forEach((r) => { for (let j = 0; j < r.length; j++) r[j] = gauss() / Math.sqrt(sizes[k]!); }));
  const acts = sizes.map((n) => new Float32Array(n)), deltas = sizes.map((n) => new Float32Array(n)), order = [...rows], batch = 96;
  let step = 0;
  for (let e = 0; e < c.epochs; e++) {
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
    const lr = 0.003 * 0.5 * (1 + Math.cos((Math.PI * e) / c.epochs)) + 1e-4;
    for (let p = 0; p < order.length; p += batch) {
      const end = Math.min(order.length, p + batch);
      for (let q = p; q < end; q++) {
        const i = order[q]!, base = at(i, Math.floor(random() * DL)), a0 = acts[0]!; // un délai tiré au sort : le modèle sert dès la confirmation et après
        for (let k = 0; k < D; k++) a0[k] = Math.max(-4, Math.min(4, (X[base + k]! - mean[k]!) * scale[k]!));
        for (let k = 0; k < L; k++) {
          const a = acts[k]!, out = acts[k + 1]!, l = layers[k]!;
          for (let u = 0; u < out.length; u++) { let s = l.b[u]!; const row = l.w[u]!; for (let j = 0; j < row.length; j++) s += row[j]! * a[j]!; out[u] = k === L - 1 ? s : Math.tanh(s); }
        }
        const guess = softmax(acts[L]!), goal = classOf(meta[i]!);
        for (let u = 0; u < CLASSES; u++) deltas[L]![u] = (guess[u]! - (u === goal ? 1 : 0)) * w[i]!;
        for (let k = L - 1; k >= 0; k--) {
          const a = acts[k]!, back = deltas[k]!, d = deltas[k + 1]!, l = layers[k]!, gr = g[k]!;
          back.fill(0);
          for (let u = 0; u < d.length; u++) { const v = d[u]!, row = l.w[u]!, gw = gr.w[u]!; gr.b[u]! += v; for (let j = 0; j < row.length; j++) { gw[j]! += v * a[j]!; if (k) back[j]! += v * row[j]!; } }
          if (k) for (let j = 0; j < back.length; j++) back[j]! *= 1 - a[j]! ** 2;
        }
      }
      step++;
      const c1 = 1 - 0.9 ** step, c2 = 1 - 0.999 ** step, n = end - p;
      const update = (x: Float32Array, gx: Float32Array, u: Float32Array, v: Float32Array, decay: number): void => {
        for (let j = 0; j < x.length; j++) {
          const q = gx[j]! / n;
          u[j] = 0.9 * u[j]! + 0.1 * q; v[j] = 0.999 * v[j]! + 0.001 * q * q;
          x[j]! -= lr * (u[j]! / c1 / (Math.sqrt(v[j]! / c2) + 1e-8) + decay * x[j]! * 10);
          gx[j] = 0;
        }
      };
      layers.forEach((l, k) => { l.w.forEach((r, u) => update(r, g[k]!.w[u]!, m1[k]!.w[u]!, m2[k]!.w[u]!, c.decay)); update(l.b, g[k]!.b, m1[k]!.b, m2[k]!.b, 0); });
    }
  }
  return { mean, scale, layers };
}

type Scored = { s: Meta; p: number; voice: number };
const auc = (r: readonly Scored[]): number => {
  let rank = 0, pos = 0;
  [...r].sort((x, y) => x.p - y.p).forEach((v, i) => { if (v.s.y) { rank += i + 1; pos++; } });
  return (rank - (pos * (pos + 1)) / 2) / (pos * (r.length - pos));
};
/** Part des vraies cordes gardées quand on tolère une part donnée de notes parasites. */
const keptAt = (r: readonly Scored[], fpr: number): number => {
  const neg = r.filter((v) => !v.s.y).map((v) => v.p).sort((a, b) => b - a), t = neg[Math.floor(neg.length * fpr)] ?? 0, pos = r.filter((v) => v.s.y);
  return pos.filter((v) => v.p > t).length / pos.length;
};

interface Job { config: number; fold: number; buffer: SharedArrayBuffer; meta: Meta[] }
if (!isMainThread) {
  const { config, fold, buffer, meta } = workerData as Job, c = CONFIGS[config]!, X = new Float32Array(buffer);
  const inside = meta.map((_, i) => i).filter((i) => meta[i]!.fold === fold), model = c.rules ? null : fit(X, meta, meta.map((_, i) => i).filter((i) => meta[i]!.fold !== fold), c, `pli ${fold}`);
  parentPort!.postMessage(DELAYS.map((_, d) => inside.map((i) => { const x = X.subarray((i * DL + d) * INPUTS, (i * DL + d + 1) * INPUTS); const p = model ? forward(model, x, c.from) : null; return [i, p ? p[0]! : rules(x), p ? p[1]! / (p[1]! + p[2]! + 1e-9) : 0.5] as const; })));
} else if (process.argv[1]?.endsWith('train.ts')) {
  const meta = JSON.parse(readFileSync('.data/noise/results/dataset.meta.json', 'utf8')) as Meta[], raw = readFileSync('.data/noise/results/dataset.f32');
  const buffer = new SharedArrayBuffer(raw.length);
  new Uint8Array(buffer).set(raw);
  if (process.argv[2] === 'export') {
    const round = (v: Float32Array): number[] => [...v].map((x) => Number(x.toPrecision(4)));
    const learn = (c: Config): string => { const m = fit(new Float32Array(buffer), meta, meta.map((_, i) => i), c, 'final'); return JSON.stringify({ mean: round(m.mean), scale: round(m.scale), layers: m.layers.map((l) => ({ w: l.w.map(round), b: round(l.b) })) }); };
    const json = learn(CHOSEN);
    writeFileSync('.data/noise/results/model-mesures.json', learn(CONFIGS[2]!)); // pour le banc seulement
    writeFileSync('src/audio/dsp/activity-model.ts', `/** Engendré par scripts/noise/train.ts export : ne pas modifier à la main. Perceptron ${INPUTS}-${CHOSEN.hidden.join('-')}-${CLASSES} (corde, voix, autre), appris sur le jeu de réglage seul. */\nexport const ACTIVITY_MODEL = ${json};\n`);
    console.log(`modèle écrit, ${(json.length / 1024).toFixed(0)} Ko`);
  } else {
    const scores = CONFIGS.map(() => DELAYS.map((): Scored[] => []));
    await Promise.all(CONFIGS.flatMap((_, config) => [0, 1, 2].map((fold) => new Promise<void>((resolve, reject) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { config, fold, buffer, meta } satisfies Job });
      w.on('message', (m: Array<Array<readonly [number, number, number]>>) => m.forEach((r, d) => r.forEach(([i, p, voice]) => scores[config]![d]!.push({ s: meta[i]!, p, voice })))).on('error', reject).on('exit', () => resolve());
    }))));
    console.log(`${'détecteur'.padEnd(40)}  AUC   voix  conv. musique  cordes gardées à 1, 3, 10 % de parasites | SNR ≥ 10 à 3 % : tout, mi2-si2, do3-si3, do4-si4, do5+`);
    CONFIGS.forEach((c, k) => [0, 2].forEach((d) => {
      const r = scores[k]![d]!, by = (p: string): string => auc(r.filter((v) => v.s.y || v.s.parasite === p)).toFixed(3), good = (f: number, l: readonly Scored[]): string => (100 * keptAt(l, f)).toFixed(1).padStart(5);
      const clear = r.filter((v) => !v.s.y || v.s.snr >= 10), zones = [0, 1, 2, 3].map((z) => good(0.03, clear.filter((v) => !v.s.y || register(v.s.midi) === z))).join(' ');
      console.log(`${`${c.name}, +${DELAYS[d]! * 11.6 | 0} ms`.padEnd(40)} ${auc(r).toFixed(3)}  ${by('voix')} ${by('conversation')} ${by('musique')}   ${good(0.01, r)} ${good(0.03, r)} ${good(0.1, r)}   | ${good(0.03, clear)}  ${zones}`);
    }));
    const neg = scores[CONFIGS.length - 1]![0]!.filter((v) => !v.s.y);
    console.log('parasites nommés « voix » :', ['voix', 'conversation', 'musique', 'bruit'].map((k) => { const r = neg.filter((v) => v.s.parasite === k); return `${k} ${(100 * r.filter((v) => v.voice > 0.5).length / r.length).toFixed(0)} %`; }).join(', '));
    writeFileSync('.data/noise/results/cv.json', JSON.stringify(scores.map((c) => c.map((r) => r.map((v) => [v.p, v.s.y, v.s.parasite, v.s.midi, v.s.snr, v.s.alone ? 1 : 0])))));
  }
}
