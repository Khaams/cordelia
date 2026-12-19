// Captures d'écran manuelles : node scripts/shot.mjs <dossier> <largeur> <hauteur> <hash...>
import { chromium } from 'playwright';
const [dir, w, h, ...hashes] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, locale: 'fr-FR' });
p.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 300)));
p.on('pageerror', (e) => console.log('erreur:', e.message.slice(0, 300)));
p.on('requestfailed', (r) => console.log('échec:', r.url()));
await p.goto(process.env.URL ?? 'http://localhost:4173/cordelia/');
await p.waitForTimeout(800);
await p.screenshot({ path: `${dir}/accueil-${w}.png` });
const go = p.getByRole('button', { name: /Continuer dans/ });
if (await go.count()) await go.click({ timeout: 3000 }); else console.log('pas de bouton ; corps :', (await p.innerHTML('body')).slice(0, 300));
for (const x of hashes) { await p.evaluate((v) => { location.hash = v; }, x); await p.waitForTimeout(400); await p.screenshot({ path: `${dir}/${x}-${w}.png` }); }
await b.close();
