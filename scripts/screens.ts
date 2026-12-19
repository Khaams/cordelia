// Captures des exercices en situation, guitare virtuelle branchée : node scripts/screens.ts <dossier> <largeur> <hauteur>
import { chromium } from 'playwright';
import { plugGuitar } from '../tests/e2e/helpers.ts';
const [dir = '.', w = '1180', h = '820'] = process.argv.slice(2);
const url = process.env.URL ?? 'http://localhost:4173/cordelia/';
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const open = async (hash: string): Promise<import('playwright').Page> => {
  const page = await (await browser.newContext({ viewport: { width: Number(w), height: Number(h) }, locale: 'fr-FR' })).newPage();
  page.on('pageerror', (e) => console.log('erreur', e.message));
  await plugGuitar(page);
  await page.goto(`${url}#${hash}`);
  await page.getByRole('button', { name: /Continuer dans/ }).click();
  return page;
};
const mic = (p: import('playwright').Page): Promise<void> => p.getByRole('button', { name: 'Activer le micro' }).click();
await Promise.all([
  (async () => {
    const p = await open('accordeur');
    await p.screenshot({ path: `${dir}/x-gate-${w}.png` });
    await mic(p);
    await p.waitForTimeout(400);
    await p.evaluate(() => window.guitar.play(50, { cents: -11, duration: 3 }));
    await p.waitForTimeout(1100);
    await p.screenshot({ path: `${dir}/x-accordeur-${w}.png` });
  })(),
  (async () => {
    const p = await open('parcours');
    await p.getByRole('button', { name: 'Semaine 2, Cordes claires' }).click();
    await p.getByRole('button', { name: /^Ode à la joie/ }).click();
    await p.screenshot({ path: `${dir}/x-intro-${w}.png` });
    await p.getByRole('button', { name: 'Commencer' }).click();
    await mic(p);
    await p.getByRole('button', { name: 'Commencer' }).click();
    await p.evaluate(() => window.guitar.sequence([64, 64, 65, 67, 67].map((midi, i) => ({ midi, at: 0.3 + i * 0.4 }))));
    await p.waitForTimeout(2900);
    await p.screenshot({ path: `${dir}/x-tab-${w}.png` });
  })(),
  (async () => {
    const p = await open('jeux');
    await p.getByRole('button', { name: /^Chasse aux notes/ }).click();
    await mic(p);
    await p.waitForTimeout(700);
    await p.screenshot({ path: `${dir}/x-chasse-${w}.png` });
  })(),
  (async () => {
    const p = await open('jeux');
    await p.getByRole('button', { name: /^Accords/ }).click();
    await mic(p);
    await p.evaluate(() => window.guitar.sequence([40, 47].map((midi, i) => ({ midi, at: 0.4 + i * 0.5 }))));
    await p.waitForTimeout(1700);
    await p.screenshot({ path: `${dir}/x-accords-${w}.png` });
  })(),
]);
await browser.close();
