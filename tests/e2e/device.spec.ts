import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { concat, silence, stringTone } from '../signals.ts';
import { enter } from './helpers.ts';

/** Vrai `getUserMedia` de Chromium, alimenté par un fichier WAV en guise de périphérique. Aucun code injecté. */
const SR = 48000;
function wav(x: Float32Array): Buffer {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return b;
}
const dir = resolve('test-results'), file = join(dir, 'la-grave.wav');
mkdirSync(dir, { recursive: true });
writeFileSync(file, wav(concat(silence(0.4, SR), stringTone({ freq: 110 * 2 ** (-20 / 1200), sr: SR, duration: 3 }))));

test.use({ permissions: ['microphone'], launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${file}`] } });
test('micro du navigateur : la grave désaccordé de -20 cents, aucun traitement de voix', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'périphérique factice propre à Chromium');
  await page.addInitScript(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => { const s = await original(c); (window as unknown as { track: MediaStreamTrack }).track = s.getAudioTracks()[0]!; return s; };
  });
  await enter(page, 'accordeur');
  await page.getByRole('button', { name: 'Activer le micro' }).click();
  await expect(page.locator('.tuner-note')).toHaveText('La2');
  await expect(page.locator('.verdict')).toHaveText('Trop bas : tends la corde');
  expect(Number(/^[+-]?\d+/.exec(await page.locator('.tuner-detail').innerText())![0])).toBeCloseTo(-20, -1);
  expect(await page.evaluate(() => (window as unknown as { track: MediaStreamTrack }).track.getSettings())).toMatchObject({ echoCancellation: false, noiseSuppression: false, autoGainControl: false });
});
