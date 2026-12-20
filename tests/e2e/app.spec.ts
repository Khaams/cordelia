import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { enter } from './helpers.ts';

const SCREENS = ['parcours', 'jeux', 'accordeur', 'studio', 'progres'];
const SIZES = [
  { name: 'iPad 11 pouces paysage', width: 1180, height: 820 }, { name: 'iPad 11 pouces portrait', width: 820, height: 1180 },
  { name: 'iPad mini portrait', width: 744, height: 1133 }, { name: 'iPad Pro 13 pouces paysage', width: 1376, height: 1032 },
  { name: 'iPad 9 paysage dans Safari', width: 1080, height: 700 }, { name: 'Split View étroit', width: 375, height: 820 }, { name: 'Split View, marge de sécurité', width: 340, height: 820 },
];

for (const size of SIZES) {
  test(`mise en page : ${size.name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.setViewportSize(size);
    await enter(page);
    for (const s of SCREENS) {
      await page.evaluate((h) => { location.hash = h; }, s);
      await expect(page.locator('main .screen')).toBeVisible();
      const r = await page.evaluate(() => {
        const main = document.querySelector('main')!;
        const small = [...document.querySelectorAll<HTMLElement>('button, select, input:not([hidden])')].filter((b) => {
          const b2 = b.getBoundingClientRect();
          return b2.width > 0 && (b2.width < 44 || b2.height < 40);
        }).map((b) => b.outerHTML.slice(0, 80));
        return { overflow: Math.max(main.scrollWidth - main.clientWidth, document.documentElement.scrollWidth - innerWidth), small };
      });
      expect(r.overflow, `${s} déborde`).toBeLessThanOrEqual(1);
      expect(r.small, `${s} : cibles tactiles trop petites`).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}

test('hors connexion : tout fonctionne après la première visite', async ({ page, context }) => {
  await enter(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => {
    const keys = await caches.keys();
    return (await Promise.all(keys.map(async (k) => (await (await caches.open(k)).keys()).length))).reduce((a, b) => a + b, 0);
  })).toBeGreaterThanOrEqual(14);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Navigation' })).toBeVisible();
  await page.evaluate(() => { location.hash = 'studio'; });
  await expect(page.getByRole('tab', { name: 'Composer' })).toBeVisible();
  const missing = await page.evaluate(async () => {
    const out: string[] = [];
    for (const u of ['capture-worklet.js', 'icon.svg', ...performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /assets/.test(n))]) {
      const ok = await fetch(u).then((r) => r.ok, () => false);
      if (!ok) out.push(u);
    }
    return out;
  });
  expect(missing).toEqual([]);
  await context.setOffline(false);
});

test('aucune requête vers l’extérieur', async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith(new URL(baseURL!).origin) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
  await enter(page);
  for (const s of SCREENS) await page.evaluate((h) => { location.hash = h; }, s);
  expect(outside).toEqual([]);
  expect(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')).toContain("connect-src 'self'");
});

test('manifeste et icônes d’installation valides', async ({ page, request, baseURL }) => {
  await page.goto('./');
  const manifest = await (await request.get(`${baseURL}manifest.webmanifest`)).json() as { display: string; scope: string; icons: Array<{ src: string; sizes: string }> };
  expect(manifest.display).toBe('standalone');
  expect(new URL(baseURL!).pathname).toBe(manifest.scope);
  for (const i of manifest.icons) expect((await request.get(`${baseURL}${i.src}`)).headers()['content-type']).toBe('image/png');
  const touch = await page.locator('link[rel=apple-touch-icon]').getAttribute('href');
  expect((await request.get(new URL(touch!, baseURL).href)).ok()).toBe(true);
});

test('sauvegarde : export, refus d’un fichier abîmé, import', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); });
  await enter(page, 'progres');
  await page.getByLabel('Objectif quotidien').selectOption('30');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter' }).click();
  const text = readFileSync(await (await download).path(), 'utf8');
  expect(JSON.parse(text)).toMatchObject({ format: 'cordelia-backup', settings: { dailyGoal: 30 } });

  const input = page.locator('input[type=file]');
  await input.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"cordelia-backup","version":1,"skills":3}') });
  await expect(page.locator('.backup [role=status]')).toContainText('abîmée');
  await page.getByLabel('Objectif quotidien').selectOption('10');
  page.once('dialog', (d) => void d.accept());
  await input.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.getByLabel('Objectif quotidien')).toHaveValue('30');
  await page.reload();
  await expect(page.getByLabel('Objectif quotidien')).toHaveValue('30');
});
