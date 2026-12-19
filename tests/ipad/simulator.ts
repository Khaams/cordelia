// Essai dans le vrai Safari d'iPadOS, sur simulateur (macOS + Xcode) :
//   SITE_PATH=cordelia npm run build && node tests/ipad/simulator.ts [dossier des captures]
// Le micro est remplacé par la guitare virtuelle ; le reste est le code de production dans WebKit iPadOS.
// Un simulateur ne dit rien du micro physique, des haut-parleurs, de la latence réelle ni des interruptions.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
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
async function tap(label: string): Promise<void> {
  const xpath = `//button[contains(normalize-space(.), "${label}")]`;
  const el = await wd<Record<string, string>>('POST', `/session/${session}/element`, { using: 'xpath', value: xpath });
  await wd('POST', `/session/${session}/element/${Object.values(el)[0]}/click`, {});
}
async function shot(name: string): Promise<void> {
  writeFileSync(`${out}/${name}.png`, Buffer.from(await wd<string>('GET', `/session/${session}/screenshot`), 'base64'));
}
const plug = (): Promise<unknown> => js(`(${virtualGuitar.toString()})({ loopbackMs: 0, deny: false })`);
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
  const created = await wd<{ sessionId: string; capabilities: Record<string, unknown> }>('POST', '/session', {
    capabilities: { alwaysMatch: { browserName: 'safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceType': 'iPad' } },
  });
  session = created.sessionId;
  add('session Safari sur simulateur', true, JSON.stringify(created.capabilities));
  await wd('POST', `/session/${session}/timeouts`, { script: 20_000, pageLoad: 60_000 });

  await go();
  const env = await js<Record<string, unknown>>(`return {
    ua: navigator.userAgent, touch: navigator.maxTouchPoints, ecran: innerWidth + 'x' + innerHeight, securise: isSecureContext,
    AudioContext: typeof AudioContext, AudioWorklet: typeof AudioWorkletNode, getUserMedia: !!navigator.mediaDevices?.getUserMedia,
    audioSession: 'audioSession' in navigator, wakeLock: 'wakeLock' in navigator, serviceWorker: 'serviceWorker' in navigator,
    persist: !!navigator.storage?.persist, partageFichiers: !!navigator.canShare?.({ files: [new File(['{}'], 'a.json', { type: 'application/json' })] }) }`);
  for (const [k, v] of Object.entries(env)) add(`environnement : ${k}`, v !== false && v !== 'undefined', v);

  await until(async () => (await text('body')).includes('Cordelia'), 10_000);
  await shot('1-accueil');
  await tap('Continuer dans le navigateur');
  await until(async () => (await text('nav')).includes('Accordeur'), 5000);
  await shot('2-parcours');

  // Accordeur : AudioContext, AudioWorklet, MessagePort vers le Worker et détection, dans WebKit iPadOS.
  await go('#accordeur');
  await plug();
  await tap('Activer le micro');
  add('micro ouvert et trames reçues', await until(async () => (await text('.tuner')) !== '', 10_000), (await text('.gate')).slice(0, 120));
  for (const [midi, cents, name] of [[40, -18, 'Mi2'], [45, 0, 'La2'], [50, 8, 'Ré3'], [64, 12, 'Mi4']] as const) {
    await play(midi, { cents, duration: 3 });
    let read = '';
    const ok = await until(async () => {
      read = `${await text('.tuner-note')} ${await text('.tuner-detail')}`;
      const c = Number(/(-?\+?\d+) cents/.exec(read)?.[1]);
      return read.startsWith(name) && Math.abs(c - cents) <= 4;
    }, 3500);
    add(`accordeur : ${name} à ${cents} cents`, ok, read.replace(/\s+/g, ' '));
    if (midi === 50) await shot('3-accordeur');
    await wait(3200);
  }

  // Exercice complet : la consigne est lue à l'écran, la note est jouée, l'exercice avance.
  await go('#');
  await until(async () => (await text('body')).includes('Les six cordes'), 5000);
  await tap('Les six cordes');
  await tap('Commencer');
  if ((await text('.gate')) !== '') await tap('Activer le micro');
  await until(async () => (await text('.prompt strong')) !== '', 10_000);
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
  const optional = /environnement : (audioSession|wakeLock|persist|partageFichiers)/;
  process.exitCode = report.some((r) => !r.ok && !optional.test(r.check)) ? 1 : 0;
}
