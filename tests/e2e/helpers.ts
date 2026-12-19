import { expect, type Page } from '@playwright/test';
import { virtualGuitar } from '../guitar.ts';

export { promptToMidi } from '../guitar.ts';

export async function plugGuitar(page: Page, o: { loopbackMs?: number; deny?: boolean } = {}): Promise<void> {
  await page.addInitScript(virtualGuitar, { loopbackMs: o.loopbackMs ?? 0, deny: o.deny ?? false });
}

export async function enter(page: Page, hash = ''): Promise<void> {
  await page.goto(`./${hash ? `#${hash}` : ''}`);
  const skip = page.getByRole('button', { name: /Continuer dans le navigateur|^Commencer$/ });
  await skip.click();
  await expect(page.getByRole('navigation', { name: 'Navigation' })).toBeVisible();
}

export const hasWebAudio = (page: Page): Promise<boolean> => page.evaluate(() => typeof AudioContext !== 'undefined' && !!navigator.mediaDevices);
