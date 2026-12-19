// Essai dans le vrai Safari d'iPadOS, sur simulateur (macOS + Xcode) :
//   SITE_PATH=cordelia npm run build && node tests/ipad/simulator.ts [dossier des captures]
// Le micro est remplacé par la guitare virtuelle ; le reste est le code de production dans WebKit iPadOS.
// Un simulateur ne dit rien du micro physique, des haut-parleurs, de la latence réelle ni des interruptions.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { renderPluck } from '../../src/audio/synth/pluck.ts';
import { promptToMidi, virtualGuitar } from '../guitar.ts';

const out = process.argv[2] ?? 'test-results/ipad';
const path = process.env.SITE_PATH ?? 'cordelia';
const url = process.env.CORDELIA_URL ?? `http://localhost:4173/${path}/`;
const DRIVER = 'http://localhost:4444';
mkdirSync(out, { recursive: true });

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const report: Array<{ check: string; ok: boolean; detail: string }> = [];
const add = (check: string, ok: boolean, detail: unknown = ''): void => {
  report.push({ check, ok, detail: String(detail) });
  console.log(`${ok ? 'OK   ' : 'ÉCHEC'} ${check}${detail === '' ? '' : ` : ${detail}`}`);
};
async function until(test: () => Promise<boolean>, ms: number): Promise<boolean> {
  for (const end = Date.now() + ms; Date.now() < end; await wait(120)) if (await test().catch(() => false)) return true;
  return false;
}

let session = '';
async function wd<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${DRIVER}${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }) });
  const j = await r.json() as { value: T & { error?: string; message?: string } };
  if (!r.ok) throw new Error(`${path} : ${j.value?.error} ${j.value?.message}`);
  return j.value;
}
const js = <T>(script: string, ...args: unknown[]): Promise<T> => wd<T>('POST', `/session/${session}/execute/sync`, { script, args });
const jsAsync = <T>(script: string): Promise<T> => wd<T>('POST', `/session/${session}/execute/async`, { script, args: [] });
const go = (hash = ''): Promise<unknown> => wd('POST', `/session/${session}/url`, { url: url + hash });
const text = (css: string): Promise<string> => js<string>('return document.querySelector(arguments[0])?.innerText ?? ""', css);
const WATCH = `if (!window.__seen) { window.__seen = []; for (const t of ['touchstart', 'touchend', 'touchcancel', 'pointerdown', 'click'])
  document.addEventListener(t, (e) => { const p = e.touches?.[0] ?? e.changedTouches?.[0] ?? e; window.__seen.push(t + '@' + Math.round(p.clientX) + ',' + Math.round(p.clientY) + ' ' + e.target.tagName + (e.isTrusted ? '' : ' (script)')); }, true); }`;
/**
 * Touche un bouton et vérifie l'effet : clic de safaridriver, puis toucher W3C, puis clic par script.
 * Tout autre chemin que le premier est signalé, avec les événements réellement reçus par la page.
 */
async function tap(label: string, effect: () => Promise<boolean>): Promise<void> {
  const value = `//button[contains(normalize-space(.), "${label}")]`;
  await js(WATCH);
  for (const how of ['clic du pilote', 'toucher W3C', 'clic par script'] as const) {
    let el: Record<string, string> = {}, id = '';
    await until(async () => { el = await wd('POST', `/session/${session}/element`, { using: 'xpath', value }); return !!(id = Object.values(el)[0]!); }, 10_000);
    if (!id) throw new Error(`bouton absent : ${label}`);
    const box = await js<string>('const r = arguments[0].getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; window.__seen.length = 0; return Math.round(x) + "," + Math.round(y) + " dessus : " + document.elementFromPoint(x, y)?.tagName', el);
    const [x, y] = box.split(' ')[0]!.split(',').map(Number);
    if (how === 'clic du pilote') await wd('POST', `/session/${session}/element/${id}/click`, {});
    else if (how === 'toucher W3C') await wd('POST', `/session/${session}/actions`, { actions: [{ type: 'pointer', id: 'doigt', parameters: { pointerType: 'touch' }, actions: [{ type: 'pointerMove', duration: 0, x, y }, { type: 'pointerDown', button: 0 }, { type: 'pause', duration: 80 }, { type: 'pointerUp', button: 0 }] }] }).catch((e: Error) => add('toucher W3C refusé', false, e.message));
    else await js('arguments[0].click()', el);
    const ok = await until(effect, 6000);
    if (ok && how === 'clic du pilote') return;
    add(`touche « ${label} » par ${how}`, ok, `cible ${box} ; reçu : ${(await js<string[]>('return window.__seen ?? []').catch(() => [])).join(', ') || 'rien'}`);
    if (ok) return;
  }
  throw new Error(`aucun effet : ${label}`);
}
async function shot(name: string): Promise<void> {
  writeFileSync(`${out}/${name}.png`, Buffer.from(await wd<string>('GET', `/session/${session}/screenshot`), 'base64'));
}
const plug = (): Promise<unknown> => js(`window.pluckString = ${renderPluck.toString()}; (${virtualGuitar.toString()})({ loopbackMs: 0, deny: false })`);
const play = (midi: number, o: object): Promise<unknown> => js('window.guitar.play(arguments[0], arguments[1])', midi, o);

const children: ChildProcess[] = [];
const run = (cmd: string, args: string[]): ChildProcess => {
  const c = spawn(cmd, args, { stdio: 'inherit', detached: true });
  c.on('error', (e) => add(`lancement de ${cmd}`, false, e.message));
  c.on('exit', (code) => { if (code) console.log(`${cmd} s'est arrêté, code ${code}`); });
  children.push(c);
  return c;
};
const kill = (c: ChildProcess): void => { try { process.kill(-c.pid!); } catch { /* déjà arrêté */ } };

try {
  const server = process.env.CORDELIA_URL ? null : run('node', ['node_modules/vite/bin/vite.js', 'preview', '--port', '4173', '--strictPort']);
  run('safaridriver', ['-p', '4444']);
  const answers = (u: string): Promise<boolean> => until(async () => (await fetch(u, { signal: AbortSignal.timeout(10_000) })).ok, 180_000);
  const [site, driver] = await Promise.all([answers(url), answers(`${DRIVER}/status`)]);
  add('site local servi', site, url);
  add('safaridriver prêt', driver);
  if (!site || !driver) throw new Error('démarrage impossible');
  const open = () => wd<{ sessionId: string; capabilities: Record<string, unknown> }>('POST', '/session', {
    capabilities: { alwaysMatch: { browserName: 'safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceType': 'iPad', 'webkit:alwaysAllowAutoplay': true, ...(process.env.IPAD_UDID ? { 'safari:deviceUDID': process.env.IPAD_UDID } : {}) } },
  });
  let created = await open().catch(() => null);
  for (let n = 2; !created && n <= 8; n++) { // Safari met du temps à s'ouvrir juste après l'allumage
    await wait(20_000);
    created = await open().catch((e: Error) => { console.log(`ouverture ${n} : ${e.message.slice(0, 110)}`); return null; });
  }
  if (!created) throw new Error('Safari ne s’ouvre pas');
  session = created.sessionId;
  add('session Safari sur simulateur', true, JSON.stringify(created.capabilities));
  await wd('POST', `/session/${session}/timeouts`, { script: 20_000, pageLoad: 60_000 });

  // Témoin : une page sans rien de Cordelia. Si le bouton n'y reçoit pas de clic, c'est le pilote qui est en cause.
  await wd('POST', `/session/${session}/url`, { url: 'data:text/html,<meta name=viewport content=width=device-width><button style="font-size:60px;margin:200px">Témoin</button>' });
  await wait(3000);
  await js(WATCH);
  const probe = Object.values(await wd<Record<string, string>>('POST', `/session/${session}/element`, { using: 'css selector', value: 'button' }))[0]!;
  await wd('POST', `/session/${session}/element/${probe}/click`, {});
  const probed = await until(async () => (await js<string[]>('return window.__seen')).some((e) => e.startsWith('click')), 6000);
  add('touche témoin, hors Cordelia', probed, (await js<string[]>('return window.__seen')).join(', ') || 'rien');

  await go();
  const env = await js<Record<string, unknown>>(`return {
    ua: navigator.userAgent, touch: navigator.maxTouchPoints, ecran: innerWidth + 'x' + innerHeight, securise: isSecureContext,
    AudioContext: typeof AudioContext, AudioWorklet: typeof AudioWorkletNode, getUserMedia: !!navigator.mediaDevices?.getUserMedia,
    audioSession: 'audioSession' in navigator, wakeLock: 'wakeLock' in navigator, serviceWorker: 'serviceWorker' in navigator,
    persist: !!navigator.storage?.persist, partageFichiers: !!navigator.canShare?.({ files: [new File(['{}'], 'a.json', { type: 'application/json' })] }) }`);
  for (const [k, v] of Object.entries(env)) add(`environnement : ${k}`, v !== false && v !== 'undefined', v);

  await until(async () => (await text('.welcome h1')) !== '', 30_000);
  await jsAsync('const done = arguments[0]; document.fonts.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))');
  await wait(4000); // le premier dessin est lent sur une machine chargée
  await shot('1-accueil');
  await tap('Continuer dans le navigateur', async () => (await text('nav')).includes('Accordeur'));
  await shot('2-parcours');

  // Accordeur : AudioContext, AudioWorklet, MessagePort vers le Worker et détection, dans WebKit iPadOS.
  await go('#accordeur');
  await plug();
  await tap('Activer le micro', async () => (await text('.tuner')) !== '');
  add('micro ouvert et trames reçues', true);
  // Lecture depuis la page toutes les 50 ms : par le pilote, chaque regard coûte parfois plus d'une seconde.
  const SAMPLE = `const q = (c) => document.querySelector(c)?.innerText ?? ''; clearInterval(window.__t);
    const s = window.__s = { t0: performance.now(), a0: window.guitar.clock(), last: performance.now(), gap: 0, n: 0, reads: [], seen: {} };
    window.__t = setInterval(() => { const now = performance.now(), note = q('.tuner-note'), c = /([-+]?\\d+) cents/.exec(q('.tuner-detail'));
      s.gap = Math.max(s.gap, now - s.last); s.last = now; s.n++; s.seen[note] = (s.seen[note] ?? 0) + 1;
      if (c && note === arguments[0]) s.reads.push(Number(c[1])); }, 50);`;
  for (const [midi, cents, name] of [[40, -18, 'Mi2'], [45, 0, 'La2'], [50, 8, 'Ré3'], [64, 12, 'Mi4'], [55, -6, 'Sol3'], [59, 15, 'Si3'], [50, 8, 'Ré3'], [64, 12, 'Mi4']] as const) {
    await js(SAMPLE, name);
    await play(midi, { cents, duration: 3 });
    if (midi === 50) await shot('3-accordeur');
    await wait(3400);
    const m = await js<{ reads: number[]; n: number; gap: number; seen: Record<string, number>; wall: number; audio: number }>(
      'clearInterval(window.__t); const s = window.__s; return { ...s, wall: performance.now() - s.t0, audio: (window.guitar.clock() - s.a0) * 1000 }');
    const sorted = [...m.reads].sort((a, b) => a - b), median = sorted[sorted.length >> 1] ?? NaN;
    add(`accordeur : ${name} à ${cents} cents`, Math.abs(median - cents) <= 3,
      `médiane ${median}, ${m.reads.length} lectures sur ${m.n} ; affiché ${JSON.stringify(m.seen)} ; plus long gel ${Math.round(m.gap)} ms ; audio avancé de ${Math.round(m.audio)} ms en ${Math.round(m.wall)} ms`);
    await wait(700);
  }

  // Exercice complet : la consigne est lue à l'écran, la note est jouée, l'exercice avance.
  await go('#');
  const asked = async (): Promise<boolean> => (await text('.prompt strong')) !== '';
  await tap('Les six cordes', async () => (await text('.runner')).includes('Commencer'));
  await tap('Commencer', async () => (await text('.gate')) !== '' || await asked());
  if (!await asked()) await tap('Activer le micro', asked);
  for (let i = 1; i <= 12; i++) {
    const midi = promptToMidi(await text('.prompt strong'), await text('.prompt-where'));
    await play(midi, { duration: 0.35 });
    const moved = await until(async () => (i < 12 ? (await text('.hud .count')) === `${i + 1}/12` : (await text('.result h1')) !== ''), 3000);
    if (!moved) { add(`chasse aux notes : note ${i}`, false, `MIDI ${midi}, affiché ${await text('.hud .count')}`); break; }
    if (i === 12) add('chasse aux notes : 12 notes reconnues', true, await text('.result h1'));
    if (i === 6) await shot('4-chasse');
    await wait(350);
  }
  await shot('5-bilan');

  add('service worker actif', await jsAsync<boolean>('const done = arguments[0]; navigator.serviceWorker.ready.then((r) => done(!!r.active), () => done(false))'));
  if (server) {
    kill(server);
    await until(async () => { try { await fetch(url); return false; } catch { return true; } }, 5000);
    await go('?horsligne');
    add('rechargement serveur éteint', await until(async () => (await text('nav')).includes('Parcours'), 10_000));
    await shot('6-hors-connexion');
    add('police et styles hors connexion', await js<boolean>('return getComputedStyle(document.body).fontFamily.includes("Bricolage") && document.styleSheets.length > 0'));
  }
} catch (e) {
  add('déroulement', false, e instanceof Error ? e.message : e);
  if (session) await shot('erreur').catch(() => undefined);
} finally {
  if (session) await wd('DELETE', `/session/${session}`).catch(() => undefined);
  children.forEach(kill);
  writeFileSync(`${out}/rapport.json`, JSON.stringify(report, null, 2));
  // Absences attendues ou sans incidence : signalées, sans faire échouer l'essai.
  const optional = /environnement : (audioSession|wakeLock|persist|partageFichiers)|^touche /;
  process.exitCode = report.some((r) => !r.ok && !optional.test(r.check)) ? 1 : 0;
}
