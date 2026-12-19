/**
 * Prépare les sons du banc : tout passe à 44,1 kHz mono dans .data/noise/ready.
 * Les musiques compressées sont décodées par Chromium (aucun codec à installer).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { readAudio, resample, writeWav, type Clip } from '../audio-io.ts';

const ROOT = '.data/noise', OUT = `${ROOT}/ready`, RATE = 44100;
const save = (kind: string, split: string, name: string, c: Clip): void => {
  mkdirSync(join(OUT, kind, split), { recursive: true });
  writeFileSync(join(OUT, kind, split, `${name}.wav`), writeWav(resample(c, RATE)));
};
const missing = (kind: string, split: string, name: string): boolean => !existsSync(join(OUT, kind, split, `${name}.wav`));

for (const split of ['dev', 'test']) {
  for (const kind of ['ami', 'demand']) for (const f of readdirSync(join(ROOT, kind, split))) {
    const name = f.replace('.wav', '');
    if (missing(kind, split, name)) save(kind, split, name, readAudio(join(ROOT, kind, split, f)));
  }
  // Phrases françaises : regroupées en pistes d'une minute environ, avec des pauses de conversation.
  const phrases = readdirSync(join(ROOT, 'fleurs', split)).sort();
  let track: number[] = [], index = 0;
  for (const f of phrases) {
    if (index >= 12) break;
    if (!missing('fleurs', split, String(index).padStart(2, '0'))) { index++; continue; }
    const c = readAudio(join(ROOT, 'fleurs', split, f));
    for (const v of c.data) track.push(v);
    for (let i = 0; i < 0.5 * c.sampleRate; i++) track.push(0);
    if (track.length > 60 * c.sampleRate) {
      save('fleurs', split, String(index++).padStart(2, '0'), { sampleRate: c.sampleRate, data: Float32Array.from(track) });
      track = [];
    }
  }
}
const browser = await chromium.launch();
const page = await browser.newPage();
for (const split of ['dev', 'test']) for (const f of readdirSync(join(ROOT, 'music-src', split))) {
  const name = f.split('.')[0]!;
  if (!missing('music', split, name)) continue;
  const b64 = readFileSync(join(ROOT, 'music-src', split, f)).toString('base64');
  const out = await page.evaluate(async ([data, rate]) => {
    const bytes = Uint8Array.from(atob(data as string), (c) => c.charCodeAt(0));
    const ctx = new OfflineAudioContext(1, 1, rate as number);
    const a = await ctx.decodeAudioData(bytes.buffer);
    const n = Math.min(a.length, 120 * a.sampleRate), mono = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let c = 0; c < a.numberOfChannels; c++) s += a.getChannelData(c)[i]!;
      mono[i] = Math.max(-32768, Math.min(32767, (s / a.numberOfChannels) * 30000));
    }
    const u = new Uint8Array(mono.buffer);
    let text = '';
    for (let i = 0; i < u.length; i += 32768) text += String.fromCharCode(...u.subarray(i, i + 32768));
    return btoa(text);
  }, [b64, RATE] as const);
  const raw = Buffer.from(out, 'base64'), data = new Float32Array(raw.length / 2);
  for (let i = 0; i < data.length; i++) data[i] = raw.readInt16LE(i * 2) / 32768;
  save('music', split, name, { sampleRate: RATE, data });
}
await browser.close();
for (const kind of readdirSync(OUT)) console.log(kind, ['dev', 'test'].map((s) => `${s} ${readdirSync(join(OUT, kind, s)).length}`).join(', '));
