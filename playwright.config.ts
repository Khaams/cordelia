import { defineConfig } from '@playwright/test';

const ipad = { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, locale: 'fr-FR', actionTimeout: 8_000 };
/** CORDELIA_URL permet de rejouer la même suite sur le site publié. */
const remote = process.env.CORDELIA_URL;
const path = process.env.SITE_PATH ?? 'cordelia', local = `http://localhost:4173/${path}/`;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4, // au-delà, les tests audio en temps réel se gênent
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: { baseURL: remote ?? local },
  ...(remote ? {} : { webServer: { env: { SITE_PATH: path }, command: 'npx vite preview --port 4173 --strictPort', url: local, reuseExistingServer: !process.env.CI } }),
  projects: [
    { name: 'chromium', use: { ...ipad, browserName: 'chromium', launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } } },
    { name: 'webkit', use: { ...ipad, browserName: 'webkit' } },
  ],
});
