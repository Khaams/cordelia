import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';

const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2' };

test('nouvelle version : proposée, jamais imposée, puis appliquée', async ({ page }) => {
  test.skip(!!process.env.CORDELIA_URL, 'simule deux versions successives sur un serveur local');
  const base = `/${process.env.SITE_PATH ?? 'cordelia'}/`;
  let version = 1;
  const server: Server = createServer((req, res) => {
    const name = new URL(req.url!, 'http://x').pathname.slice(base.length) || 'index.html';
    readFile(`dist/${name}`).then((raw) => {
      let body: Buffer | string = raw;
      if (version === 2 && name === 'index.html') body = raw.toString().replace('<html', '<html data-version="2"');
      // Une vraie publication change la révision de index.html dans la liste du service worker.
      if (version === 2 && name === 'sw.js') body = raw.toString().replace('url:"index.html",revision:"', '$&ff');
      res.writeHead(200, { 'content-type': TYPES[name.split('.').pop()!] ?? 'application/octet-stream', 'cache-control': 'max-age=0' }).end(body);
    }, () => res.writeHead(404).end());
  });
  await new Promise<void>((r) => server.listen(0, 'localhost', r));
  try {
    await page.goto(`http://localhost:${(server.address() as AddressInfo).port}${base}`);
    await page.getByRole('button', { name: /Continuer dans/ }).click();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect(page.locator('html')).not.toHaveAttribute('data-version', '2');
    version = 2;
    await page.reload();
    const update = page.getByRole('button', { name: /Mettre à jour/ });
    await expect(update).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-version', '2');
    await update.click();
    await expect(page.locator('html')).toHaveAttribute('data-version', '2');
    await expect(page.getByRole('navigation', { name: 'Navigation' })).toBeVisible(); // la progression est restée
    await expect(update).toHaveCount(0);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
