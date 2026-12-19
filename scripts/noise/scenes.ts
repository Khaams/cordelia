/**
 * Scènes sonores du banc de bruit : guitare réelle (GuitarSet) seule ou mélangée à des voix, des bruits
 * et de la musique, et ces parasites seuls. Tout est déterministe : mêmes graines, mêmes scènes.
 *
 * Réglage (dev) et test ne partagent aucun guitariste, locuteur, lieu ni artiste.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FFT } from '../../src/audio/dsp/fft.ts';
import { readAudio, resample } from '../audio-io.ts';

export const RATE = 44100;
export type Split = 'dev' | 'test';
export type Parasite = 'voix' | 'conversation' | 'bruit' | 'musique';
export const PARASITES: readonly Parasite[] = ['voix', 'conversation', 'bruit', 'musique'];
const FOLDER: Record<Parasite, string> = { voix: 'fleurs', conversation: 'ami', bruit: 'demand', musique: 'music' };
export const SNRS = [20, 10, 5, 0] as const;
/** Niveau d'un parasite seul, par rapport au niveau de jeu habituel (dB). */
export const ALONE = [0, 10, 20] as const;
/** Niveau actif médian de la guitare dans GuitarSet (dBFS) : référence des scènes sans guitare. */
export const NOMINAL_DB = -28;

export interface Truth { s: number; end: number; midi: number; /** Note jouée seule : la seule qu'un détecteur monophonique doit entendre. */ alone: boolean }
export interface SceneSpec {
  /** `jeu` : solo continu. `exercice` : notes isolées séparées de silences. `vif` : notes courtes et détachées, au rythme de syllabes. `seul` : parasite sans guitare. */
  kind: 'jeu' | 'exercice' | 'vif' | 'seul';
  split: Split;
  source: string;
  parasite: Parasite | null;
  /** SNR guitare / parasite (dB). Pour `seul`, écart sous le niveau nominal de la guitare. */
  snr: number;
  /** Guitare captée à distance dans une pièce réverbérante, et non de près en studio. */
  room: boolean;
  /** Groupe de rééchantillonnage statistique (guitariste ou enregistrement). */
  group: string;
  /** Réservé à l'apprentissage : parasite et position imposés, pour séparer les groupes. */
  with?: string;
  offset?: number;
  /** Transposition de la guitare et du parasite (demi-tons), par changement de vitesse. */
  shift?: number;
  shiftOther?: number;
  /** Graine d'un timbre tiré au hasard : autre guitare, autre micro, autre voix. */
  timbre?: string;
}
export interface Scene extends SceneSpec { audio: Float32Array; truth: Truth[] }

export function rng(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SOLO = '.data/guitarset/solo', READY = '.data/noise/ready';
const PLAYERS: Record<Split, readonly string[]> = { dev: ['00', '01', '02'], test: ['03', '04', '05'] };
type Raw = [start: number, duration: number, midi: number, string: number];
const solos = (player: string): string[] => readdirSync(SOLO).filter((f) => f.endsWith('.json') && f.startsWith(player)).sort();

const cache = new Map<string, Float32Array>();
function load(path: string): Float32Array {
  let x = cache.get(path);
  if (!x) {
    x = readAudio(path).data;
    if (cache.size > 24) cache.delete(cache.keys().next().value!);
    cache.set(path, x);
  }
  return x;
}

function truthOf(notes: readonly Raw[], limit: number): Truth[] {
  return notes.filter((n) => n[0] < limit).map((n, i, all) => {
    const [s, d, midi] = n;
    const end = Math.min(s + d, all[i + 1]?.[0] ?? Infinity);
    return { s, end, midi, alone: end - s >= 0.09 && all.every((m, j) => j === i || m[0] + m[1] <= s + 0.02 || m[0] >= s + 0.09) };
  });
}

/** Niveau des passages actifs : moyenne d'énergie des tranches de 50 ms situées à moins de 15 dB du 95e centile. */
export function activeDb(x: Float32Array): number {
  const n = Math.round(RATE * 0.05), p: number[] = [];
  for (let i = 0; i + n <= x.length; i += n) {
    let s = 0;
    for (let j = i; j < i + n; j++) s += x[j]! * x[j]!;
    p.push(s / n);
  }
  const top = [...p].sort((a, b) => a - b)[Math.floor(p.length * 0.95)]! / 10 ** 1.5;
  const on = p.filter((v) => v >= top);
  return 10 * Math.log10(on.reduce((a, b) => a + b, 0) / on.length + 1e-12);
}

/** Réponse d'une pièce : son direct, quelques réflexions précoces, queue exponentielle assourdie. */
function room(random: () => number): Float32Array {
  const rt60 = 0.25 + 0.3 * random(), direct = 1 + 6 * random(); // rapport direct / réverbéré (dB), guitare ou voix à 1 m environ
  const h = new Float32Array(Math.round(rt60 * 0.8 * RATE));
  let low = 0;
  for (let i = Math.round(0.004 * RATE); i < h.length; i++) {
    low += 0.35 * ((random() + random() - 1) - low);
    h[i] = low * 10 ** ((-3 * i) / RATE / rt60);
  }
  for (let k = 0; k < 6; k++) h[Math.round((0.002 + 0.025 * random()) * RATE)]! += (random() - 0.5) * 0.6;
  const energy = h.reduce((a, v) => a + v * v, 0), g = 10 ** (-direct / 20) / Math.sqrt(energy);
  for (let i = 0; i < h.length; i++) h[i]! *= g;
  h[0] = 1;
  return h;
}
function convolve(x: Float32Array, h: Float32Array): Float32Array {
  const n = 65536, step = n - h.length, fft = new FFT(n), out = new Float32Array(x.length);
  const hr = new Float32Array(n), hi = new Float32Array(n);
  hr.set(h);
  fft.forward(hr, hi);
  for (let a = 0; a < x.length; a += step) {
    const re = new Float32Array(n), im = new Float32Array(n);
    re.set(x.subarray(a, Math.min(x.length, a + step)));
    fft.forward(re, im);
    for (let k = 0; k < n; k++) {
      const r = re[k]! * hr[k]! - im[k]! * hi[k]!;
      im[k] = -(re[k]! * hi[k]! + im[k]! * hr[k]!); // conjugué : la transformée directe sert alors d'inverse
      re[k] = r;
    }
    fft.forward(re, im);
    for (let i = 0; i < n && a + i < out.length; i++) out[a + i]! += re[i]! / n;
  }
  return out;
}

const SECONDS = { jeu: 30, seul: 60 };
function guitar(spec: SceneSpec): { audio: Float32Array; truth: Truth[] } {
  if (spec.kind === 'jeu') {
    const audio = load(join(SOLO, `${spec.source}.wav`)).slice(0, SECONDS.jeu * RATE);
    return { audio, truth: truthOf(JSON.parse(readFileSync(join(SOLO, `${spec.source}.json`), 'utf8')) as Raw[], audio.length / RATE - 0.3) };
  }
  // Exercice : des notes réelles découpées dans d'autres solos, séparées par 0,6 à 2,4 s, comme un élève qui cherche.
  const brisk = spec.kind === 'vif', random = rng(`${spec.kind} ${spec.source}`);
  const [player, part] = spec.source.split('-') as [string, string];
  const files = solos(player).filter((_, i) => i % 6 !== 0 && i % 2 === Number(part));
  const clips: Array<{ file: string; a: number; b: number; s: number; midi: number }> = [];
  for (const f of files) {
    const notes = JSON.parse(readFileSync(join(SOLO, f), 'utf8')) as Raw[];
    notes.forEach(([s, d, midi], i) => {
      const next = notes[i + 1]?.[0] ?? Infinity;
      const quiet = notes.every((m, j) => j === i || m[0] + m[1] < s - 0.07 || m[0] > s);
      if (quiet && s > 0.1 && Math.min(d, next - s) >= 0.3) clips.push({ file: f.replace('.json', '.wav'), a: s - 0.06, b: Math.min(s + d, next - 0.06, s + 2.2), s, midi });
    });
  }
  const parts: Array<{ at: number; x: Float32Array }> = [], truth: Truth[] = [];
  let t = 1;
  for (let k = 0; k < (brisk ? 48 : 24) && clips.length; k++) {
    const c = clips.splice(Math.floor(random() * clips.length), 1)[0]!;
    const x = load(join(SOLO, c.file)).slice(Math.round(c.a * RATE), Math.round((brisk ? Math.min(c.b, c.s + 0.14 + 0.4 * random()) : c.b) * RATE));
    const fadeIn = 0.01 * RATE, fadeOut = (brisk ? 0.03 + 0.1 * random() : 0.04) * RATE;
    for (let i = 0; i < fadeIn; i++) x[i]! *= i / fadeIn;
    for (let i = 0; i < fadeOut && i < x.length; i++) x[x.length - 1 - i]! *= i / fadeOut;
    parts.push({ at: Math.round(t * RATE), x });
    truth.push({ s: t + (c.s - c.a), end: t + x.length / RATE, midi: c.midi, alone: true });
    t += x.length / RATE + (brisk ? 0.03 + 0.35 * random() : 0.6 + 1.8 * random());
  }
  const audio = new Float32Array(Math.ceil(t * RATE));
  for (const p of parts) audio.set(p.x, p.at);
  // Bruit de fond de studio : un silence numérique parfait n'existe pas devant un micro.
  for (let i = 0; i < audio.length; i++) audio[i]! += (random() + random() - 1) * 2e-4;
  return { audio, truth };
}

/**
 * Voix chantée ou tenue, entièrement synthétique (apprentissage seulement). Les corpus de parole contiennent peu de sons
 * à hauteur stable, qui ressemblent le plus à une corde : le détecteur doit en avoir vu. Attaque d'au moins 25 ms et pas
 * de décroissance : un son tenu qui s'éteint dès l'attaque serait une corde pincée, pas une voix.
 */
const SUNG = 'synthese-';
function sung(name: string, samples: number): Float32Array {
  const random = rng(name), between = (a: number, b: number): number => a + (b - a) * random(), out = new Float32Array(samples);
  const base = between(38, 66), tilt = between(6, 16), held = random() < 0.5;
  for (let at = 0.3; at < samples / RATE - 0.2;) {
    const seconds = held ? between(0.25, 1.6) : between(0.09, 0.35), n = Math.min(Math.round(seconds * RATE), samples - Math.round(at * RATE)), start = Math.round(at * RATE);
    const midi = base + Math.round(between(-5, 7)), glide = random() < 0.4 ? between(-3, 3) : between(-0.3, 0.3), vibrato = random() < 0.5 ? between(0.1, 0.7) : 0, speed = between(4.5, 6.5);
    const formants = [between(260, 850), between(850, 2400), between(2300, 3200)], widths = formants.map((f) => 60 + 0.06 * f), level = between(0.4, 1);
    const attack = between(0.025, 0.1) * RATE, release = between(0.03, 0.15) * RATE, breath = between(0.002, 0.03);
    const count = Math.min(60, Math.floor(4800 / (440 * 2 ** ((midi + 4 - 69) / 12))));
    const gains = Array.from({ length: count }, (_, k) => {
      const f = (k + 1) * 440 * 2 ** ((midi - 69) / 12);
      return 10 ** (-tilt * Math.log2(k + 1) / 20) * formants.reduce((a, c, j) => a + (1 / (j + 1)) / (1 + ((f - c) / widths[j]!) ** 2), 0.03);
    });
    let phase = 0, drift = 0;
    for (let i = 0; i < n; i++) {
      const t = i / RATE;
      if (i % 220 === 0) drift = 0.7 * drift + 0.06 * (random() - 0.5);
      phase += 2 * Math.PI * 440 * 2 ** ((midi + glide * (i / n) + drift + vibrato * Math.sin(2 * Math.PI * speed * t) - 69) / 12) / RATE;
      let y = breath * (random() - 0.5);
      for (let k = 0; k < count; k++) y += gains[k]! * Math.sin(phase * (k + 1));
      out[start + i]! += level * y * Math.min(1, i / attack, (n - i) / release);
    }
    at += seconds + (random() < 0.3 ? between(0.15, 0.7) : between(0, 0.08));
  }
  return out;
}

function parasite(kind: Parasite, split: Split, name: string, samples: number, offset: number): Float32Array {
  if (name.startsWith(SUNG)) return sung(name, samples);
  const x = load(join(READY, FOLDER[kind], split, name));
  const out = new Float32Array(samples), start = Math.floor(offset * Math.max(1, x.length - samples));
  for (let i = 0; i < samples; i++) out[i] = x[(start + i) % x.length]!;
  // Voix et musiques sont enregistrées de près ; réunions et bruits le sont déjà dans leur lieu.
  return kind === 'voix' || kind === 'musique' ? convolve(out, room(rng(`pièce ${name}`))) : out;
}
const names = (kind: Parasite, split: Split): string[] => readdirSync(join(READY, FOLDER[kind], split)).sort();

/**
 * Scènes d'apprentissage, tirées du seul jeu de réglage et disjointes de celles du banc (autres solos, autres tirages).
 * Chaque scène porte son groupe : guitariste et parasites d'un même groupe ne sont jamais répartis entre apprentissage et contrôle.
 */
export function trainingSpecs(): Array<SceneSpec & { fold: number }> {
  const out: Array<SceneSpec & { fold: number }> = [], split = 'dev' as const;
  PLAYERS.dev.forEach((player, fold) => {
    const random = rng(`apprentissage ${player}`);
    const bases: Array<Pick<SceneSpec, 'kind' | 'source'>> = solos(player).filter((_, i) => i % 6 !== 0).map((f) => ({ kind: 'jeu', source: f.replace('.json', '') }));
    for (let k = 0; k < 8; k++) bases.push({ kind: 'exercice', source: `${player}-${k % 2}-a${k}` }, { kind: 'vif', source: `${player}-${k % 2}-v${k}` });
    // Une version d'origine et une version transposée, plutôt vers le grave : les solos contiennent peu de basses.
    for (const b of bases.flatMap((x) => [{ ...x, shift: 0 }, { ...x, shift: Math.round(-8 + 11 * random()) }])) {
      const base = { ...b, split, room: random() < 0.5, group: player, fold, timbre: random() < 0.75 ? `${b.source} ${b.shift}` : undefined };
      out.push({ ...base, parasite: null, snr: Infinity });
      if (random() < 0.12) out.push({ ...base, parasite: 'voix', snr: 20 * random(), with: `${SUNG}m${out.length}`, offset: 0 });
      for (const p of PARASITES) {
        const mine = names(p, split).filter((_, i) => i % 3 === fold);
        out.push({ ...base, parasite: p, snr: 25 * random(), shiftOther: b.shift ? 6 * random() - 3 : 0, with: mine[Math.floor(random() * mine.length)]!, offset: random() });
      }
    }
  });
  for (const p of PARASITES) names(p, split).forEach((n, i) => {
    const parts = p === 'conversation' ? 8 : p === 'bruit' ? 5 : p === 'musique' ? 2 : 1;
    for (let k = 0; k < parts; k++) out.push({ kind: 'seul', split, source: n, parasite: p, snr: (k * 7) % 25, room: p === 'voix' || p === 'musique', group: n, offset: parts > 1 ? k / (parts - 1) : 0, shiftOther: k % 2 ? 2.5 : 0, timbre: k % 3 ? `${n} ${k}` : undefined, fold: i % 3 });
    if (p === 'voix') for (const shiftOther of [-3, 3]) out.push({ kind: 'seul', split, source: n, parasite: p, snr: 10, room: true, group: n, offset: 0, shiftOther, timbre: `${n} ${shiftOther}`, fold: i % 3 });
  });
  for (let i = 0; i < 12; i++) out.push({ kind: 'seul', split, source: `${SUNG}${i}`, parasite: 'voix', snr: (i * 7) % 25, room: i % 2 === 1, group: 'synthese', timbre: i % 3 ? `s${i}` : undefined, fold: i % 3 });
  return out;
}

/** Liste complète des scènes d'une partition. */
export function specs(split: Split): SceneSpec[] {
  const out: SceneSpec[] = [], bases: SceneSpec[] = [];
  for (const p of PLAYERS[split]) {
    solos(p).filter((_, i) => i % 6 === 0).forEach((f, i) => bases.push({ kind: 'jeu', split, source: f.replace('.json', ''), parasite: null, snr: Infinity, room: i % 2 === 1, group: p }));
    for (const part of [0, 1]) for (const kind of ['exercice', 'vif'] as const) bases.push({ kind, split, source: `${p}-${part}`, parasite: null, snr: Infinity, room: part === 1, group: p });
  }
  out.push(...bases);
  for (const b of bases) for (const k of PARASITES) for (const snr of SNRS) out.push({ ...b, parasite: k, snr });
  for (const k of PARASITES) for (const n of names(k, split)) for (const snr of ALONE) out.push({ kind: 'seul', split, source: n, parasite: k, snr, room: k === 'voix' || k === 'musique', group: n });
  return out;
}

/** Deux résonances larges et une pente : change le timbre sans toucher à la hauteur ni à l'attaque. */
function recolour(x: Float32Array, seed: string): Float32Array {
  const random = rng(`timbre ${seed}`);
  let y = x;
  for (let k = 0; k < 3; k++) {
    const f = 120 * 35 ** random(), q = 0.4 + random(), g = (random() - 0.5) * 20, w = (2 * Math.PI * f) / RATE, A = 10 ** (g / 40), al = Math.sin(w) / 2 / q, c = Math.cos(w);
    const a0 = 1 + al / A, b0 = (1 + al * A) / a0, b1 = (-2 * c) / a0, b2 = (1 - al * A) / a0, a2 = (1 - al / A) / a0, out = new Float32Array(y.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < y.length; i++) {
      const v = b0 * y[i]! + b1 * x1 + b2 * x2 - b1 * y1 - a2 * y2;
      x2 = x1; x1 = y[i]!; y2 = y1; y1 = v;
      out[i] = v;
    }
    y = out;
  }
  return y;
}
const transpose = (x: Float32Array, semitones: number): Float32Array => resample({ sampleRate: RATE * 2 ** (semitones / 12), data: x }, RATE).data;

export function build(spec: SceneSpec): Scene {
  const other = (kind: Parasite, name: string, n: number, offset: number): Float32Array => {
    const x = spec.shiftOther
      ? transpose(parasite(kind, spec.split, name, Math.ceil(n * 2 ** (spec.shiftOther / 12)) + 2, offset), spec.shiftOther).slice(0, n)
      : parasite(kind, spec.split, name, n, offset);
    return spec.timbre ? recolour(x, `${spec.timbre} parasite`) : x;
  };
  if (spec.kind === 'seul') {
    const n = SECONDS.seul * RATE, audio = other(spec.parasite!, spec.source, n, spec.offset ?? 0.5);
    const gain = 10 ** ((NOMINAL_DB - spec.snr - activeDb(audio)) / 20);
    for (let i = 0; i < n; i++) audio[i]! *= gain;
    return { ...spec, audio, truth: [] };
  }
  const g = guitar(spec);
  if (spec.shift) {
    const ratio = 2 ** (spec.shift / 12);
    g.audio = transpose(g.audio, spec.shift);
    g.truth = g.truth.map((t) => ({ ...t, s: t.s / ratio, end: t.end / ratio, midi: t.midi + spec.shift! }));
  }
  if (spec.timbre) g.audio = recolour(g.audio, spec.timbre);
  if (spec.room) g.audio = convolve(g.audio, room(rng(`pièce ${spec.source}`)));
  if (!spec.parasite) return { ...spec, ...g };
  // Le choix du parasite ne dépend pas du SNR : d'un niveau à l'autre, seule l'intensité change.
  const random = rng(`${spec.source} ${spec.parasite}`), list = names(spec.parasite, spec.split);
  const x = other(spec.parasite, spec.with ?? list[Math.floor(random() * list.length)]!, g.audio.length, spec.offset ?? random());
  const gain = 10 ** ((activeDb(g.audio) - spec.snr - activeDb(x)) / 20);
  const audio = new Float32Array(g.audio.length);
  for (let i = 0; i < audio.length; i++) audio[i] = Math.max(-1, Math.min(1, g.audio[i]! + gain * x[i]!));
  return { ...spec, audio, truth: g.truth };
}
