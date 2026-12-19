import { expect, test } from '@playwright/test';
import { enter, hasWebAudio, plugGuitar, promptToMidi } from './helpers.ts';

// Le WebKit de Playwright pour Windows est compilé sans Web Audio : ces tests y sont ignorés, pas réussis.
test.beforeEach(async ({ page, baseURL }) => {
  await page.goto(`${baseURL}icon.svg`);
  test.skip(!(await hasWebAudio(page)), 'Web Audio absent de ce navigateur');
});

test('accordeur : lit la note et l’écart en cents', async ({ page }) => {
  await plugGuitar(page);
  await enter(page, 'accordeur');
  await page.getByRole('button', { name: 'Activer le micro' }).click();
  await expect(page.locator('.tuner')).toBeVisible();
  for (const [midi, cents, name] of [[40, -18, 'Mi2'], [45, 0, 'La2'], [64, 12, 'Mi4']] as const) {
    await page.evaluate(([m, c]) => window.guitar.play(m!, { cents: c, duration: 2.5 }), [midi, cents]);
    await expect(page.locator('.tuner-note')).toHaveText(name);
    await expect.poll(async () => Number(/^[+-]?\d+/.exec(await page.locator('.tuner-detail').innerText())?.[0]), { intervals: [100] }).toBeGreaterThan(cents - 4);
    expect(Number(/^[+-]?\d+/.exec(await page.locator('.tuner-detail').innerText())![0])).toBeLessThan(cents + 4);
    await page.waitForTimeout(2600);
  }
});

test('leçon à ton rythme : notes justes, erreur comptée, progression conservée après rechargement', async ({ page }) => {
  await plugGuitar(page);
  await enter(page);
  await page.getByRole('button', { name: /^Le pouls/ }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Activer le micro' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  const status = page.locator('.tab-status');
  await expect(page.locator('.tab-head h2')).toContainText('1re corde, à vide');
  await page.evaluate(() => window.guitar.play(62, { duration: 0.35 }));
  await expect(status).toContainText('C’était Ré');
  await page.waitForTimeout(400);
  const notes = [64, 64, 64, 64, 59, 59, 59, 59, 55, 55, 55, 55, 64, 64];
  await page.evaluate((n) => window.guitar.sequence(n.map((midi, i) => ({ midi, at: 0.1 + i * 0.42 }))), notes);
  await expect(page.locator('.result')).toBeVisible({ timeout: 12000 });
  await expect(page.locator('.result h1')).toHaveText(/^9[23] %$/); // 13 sur 14, une erreur ; 12 sur 13 si une microcoupure audio rend une note douteuse
  await expect(page.locator('.stars .won')).toHaveCount(3);
  await page.reload();
  await expect(page.getByRole('button', { name: /^Le pouls/ }).locator('em .won')).toHaveCount(3);
});

test('chasse aux notes : suit la consigne affichée jusqu’au bilan', async ({ page }) => {
  await plugGuitar(page);
  await enter(page);
  await page.getByRole('button', { name: /^Les six cordes/ }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Activer le micro' }).click();
  for (let i = 0; i < 12; i++) {
    await expect(page.locator('.hud .count')).toHaveText(`${i + 1}/12`);
    const midi = promptToMidi(await page.locator('.prompt strong').innerText(), await page.locator('.prompt-where').innerText());
    await page.evaluate((m) => window.guitar.play(m, { duration: 0.3 }), midi);
    if (i < 11) await expect(page.locator('.hud .count')).toHaveText(`${i + 2}/12`);
    await page.waitForTimeout(350);
  }
  await expect(page.locator('.result h1')).toHaveText('100 %');
});

test('mode tempo : notes jouées sur le temps reconnues, métronome renvoyé dans le micro toléré', async ({ page }) => {
  await plugGuitar(page);
  await enter(page, 'jeux');
  const row = page.locator('.songs li').filter({ hasText: 'La balançoire' });
  await row.getByRole('button', { name: /Au tempo/ }).click();
  await page.getByRole('button', { name: 'Activer le micro' }).click();
  await expect(page.locator('.tab-canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Commencer' }).click();
  const beat = 60 / 54; // 72 BPM x 0,75
  const beats = [[0, 59], [1, 60], [2, 62], [3, 60], [4, 62], [6, 64], [8, 64], [9, 62], [10, 60], [11, 59], [12, 60]];
  await page.evaluate(({ beats, beat }) => window.guitar.sequence(beats.map(([b, midi]) => ({ midi: midi!, at: 0.1 + (4 + b!) * beat }))), { beats, beat });
  await expect(page.locator('.result')).toBeVisible({ timeout: 30000 });
  expect(Number.parseInt(await page.locator('.result h1').innerText(), 10)).toBeGreaterThanOrEqual(90);
  await expect(page.locator('.result .goal')).toContainText('plus vite');
});

test('calibrage : retrouve un aller-retour acoustique connu', async ({ page }) => {
  await plugGuitar(page, { loopbackMs: 90 });
  await enter(page, 'progres');
  await page.getByRole('button', { name: /Diagnostic et calibrage/ }).click();
  await page.getByRole('button', { name: 'Lancer la mesure' }).click();
  const status = page.locator('.diagnostic [role=status]');
  await expect(status).toContainText('Enregistré', { timeout: 15000 });
  const ms = Number(/de (\d+) ms/.exec(await status.innerText())![1]);
  console.log(`aller-retour imposé 90 ms, mesuré ${ms} ms`);
  expect(ms).toBeGreaterThanOrEqual(85);
  expect(ms).toBeLessThan(170); // 90 ms d'air simulé + tampons du flux audio du navigateur
});

test('interruption : écran de reprise, puis l’exercice continue où il en était', async ({ page }) => {
  await plugGuitar(page);
  await enter(page);
  await page.getByRole('button', { name: /^Le pouls/ }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Activer le micro' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.evaluate(() => window.guitar.sequence([0, 1, 2, 3].map((i) => ({ midi: 64, at: 0.2 + i * 0.4 }))));
  await expect(page.locator('.tab-status')).toContainText('Série de 4');
  await page.evaluate(() => window.guitar.endTrack());
  const overlay = page.getByRole('button', { name: /Touche l’écran pour reprendre/ });
  await expect(overlay).toBeVisible();
  await overlay.click();
  await expect(overlay).toBeHidden();
  expect(await page.evaluate(() => window.guitar.opened)).toBe(2);
  await page.evaluate(() => window.guitar.sequence([{ midi: 59, at: 0.4 }]));
  await expect(page.locator('.tab-status')).toContainText('Série de 5');
});

test('micro refusé : explication et nouvel essai', async ({ page }) => {
  await plugGuitar(page, { deny: true });
  await enter(page, 'accordeur');
  await page.getByRole('button', { name: 'Activer le micro' }).click();
  await expect(page.getByRole('heading', { name: 'Le micro est bloqué' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Réessayer' })).toBeEnabled();
});

test('le micro se ferme en quittant l’exercice', async ({ page }) => {
  await plugGuitar(page);
  await enter(page, 'accordeur');
  await page.getByRole('button', { name: 'Activer le micro' }).click();
  await expect(page.locator('.tuner')).toBeVisible();
  await page.getByRole('button', { name: 'Parcours', exact: true }).click();
  await page.getByRole('button', { name: 'Accordeur', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Activer le micro' })).toBeVisible();
});

test('composition : un riff joué est transcrit, gardé et retrouvé', async ({ page }) => {
  await plugGuitar(page);
  await enter(page, 'studio');
  await page.getByRole('tab', { name: 'Composer' }).click();
  await page.getByRole('button', { name: 'Activer le micro' }).click();
  await page.locator('.record').click();
  await page.evaluate(() => window.guitar.sequence([40, 43, 45, 47, 50].map((midi, i) => ({ midi, at: 0.2 + i * 0.4 }))));
  await expect(page.locator('.recorder p')).toHaveText('5 notes captées');
  await page.locator('.record').click();
  await page.getByRole('button', { name: 'Garder' }).click();
  await expect(page.locator('.songs li span')).toHaveText('Mi Sol La Si Ré');
  await page.reload();
  await page.getByRole('tab', { name: 'Composer' }).click();
  await page.getByRole('button', { name: 'Activer le micro' }).click();
  await expect(page.locator('.songs li')).toHaveCount(1);
});

test('première note : entendue dès que l’exercice s’affiche', async ({ page }) => {
  await plugGuitar(page);
  await enter(page);
  await page.getByRole('button', { name: /^Les six cordes/ }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  for (let i = 0; i < 4; i++) { // quatre ouvertures du micro d'affilée
    await page.getByRole('button', { name: 'Activer le micro' }).click();
    await expect(page.locator('.hud .count')).toHaveText('1/12');
    const midi = promptToMidi(await page.locator('.prompt strong').innerText(), await page.locator('.prompt-where').innerText());
    await page.evaluate((m) => window.guitar.play(m, { duration: 0.3 }), midi);
    await expect(page.locator('.hud .count')).toHaveText('2/12');
    if (i === 3) break;
    await page.reload();
    await page.getByRole('button', { name: /^Les six cordes/ }).click();
    await page.getByRole('button', { name: 'Commencer' }).click();
  }
});

test('canal audio direct en panne : le mode relais prend la suite', async ({ page }) => {
  await plugGuitar(page);
  await page.addInitScript(() => {
    // Le port destiné au Worklet n'arrive jamais : plus aucune trame par la voie directe.
    const post = MessagePort.prototype.postMessage as (this: MessagePort, ...a: unknown[]) => void;
    MessagePort.prototype.postMessage = function (this: MessagePort, ...a: unknown[]) {
      if ((a[0] as { port?: unknown } | null)?.port) return;
      post.apply(this, a);
    } as typeof MessagePort.prototype.postMessage;
  });
  await enter(page, 'accordeur');
  await page.getByRole('button', { name: 'Activer le micro' }).click();
  await expect(page.locator('.gate')).toHaveCount(0, { timeout: 9000 });
  await page.evaluate(() => window.guitar.play(50, { duration: 1.5 }));
  await expect(page.locator('.tuner-note')).toHaveText('Ré3');
});
