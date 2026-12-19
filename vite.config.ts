import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
// Nom seul, sans barres : Git Bash sous Windows réécrirait « /cordelia/ » en chemin de fichier.
const base = process.env.SITE_PATH ? `/${process.env.SITE_PATH}/` : '/';

/** Le navigateur lui-même interdit tout envoi vers l'extérieur : le son ne peut pas quitter l'appareil. */
const csp = (): Plugin => ({
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [{
    tag: 'meta',
    injectTo: 'head-prepend',
    attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'",
    },
  }],
});

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { target: 'safari17', assetsInlineLimit: 0 },
  worker: { format: 'es' },
  plugins: [
    react(),
    csp(),
    VitePWA({
      registerType: 'prompt', // jamais de rechargement surprise au milieu d'un morceau
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'], cleanupOutdatedCaches: true, navigateFallback: `${base}index.html` },
      manifest: {
        id: base, start_url: base, scope: base,
        name: 'Cordelia, apprendre la guitare', short_name: 'Cordelia', lang: 'fr',
        description: 'Apprendre la guitare en huit semaines. Gratuit, hors connexion, sans compte.',
        display: 'standalone', orientation: 'any', background_color: '#17120f', theme_color: '#17120f',
        categories: ['education', 'music'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});
