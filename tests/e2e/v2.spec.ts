import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { enter, hasWebAudio, plugGuitar, promptToMidi } from './helpers.ts';

const read = (page: Page, store: string): Promise<Array<Record<string, unknown>>> => page.evaluate((name) => new Promise((resolve, reject) => {
  const open = indexedDB.open('cordelia');
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const all = open.result.transaction(name).objectStore(name).getAll();
    all.onsuccess = () => { open.result.close(); resolve(all.result as Array<Record<string, unknown>>); };
  };
}), store);
const prompt = async (page: Page): Promise<number> => promptToMidi(await page.locator('.prompt strong').innerText(), await page.locator('.prompt-where').innerText());
async function startHunt(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Les six cordes/ }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.getByRole('button', { name: 'Activer le micro' }).click();
  await expect(page.locator('.hud .count')).toHaveText('1/12');
}

test.describe('avec micro', () => {
  test.beforeEach(async ({ page }) => {
    await plugGuitar(page);
    await enter(page);
    test.skip(!(await hasWebAudio(page)), 'Web Audio absent de ce navigateur');
  });

  test('quelqu’un parle sans guitare : rien ne change, rien n’est noté', async ({ page }) => {
    await startHunt(page);
    const target = await prompt(page);
    await page.evaluate(() => window.guitar.speak(7));
    await page.waitForTimeout(7600);
    await expect(page.locator('.hud .count')).toHaveText('1/12');
    await expect(page.getByText('C’était')).toHaveCount(0);
    expect((await read(page, 'attempts')).filter((a) => a.result !== 'non-evaluable')).toEqual([]);
    // La guitare reste entendue juste après.
    await page.evaluate((m) => window.guitar.play(m, { duration: 0.6 }), target);
    await expect(page.locator('.hud .count')).toHaveText('2/12');
  });

  test('exercice quitté en route : séance gardée, reprise au même endroit', async ({ page }) => {
    await startHunt(page);
    for (let i = 0; i < 3; i++) {
      const midi = await prompt(page);
      await page.evaluate((m) => window.guitar.play(m, { duration: 0.3 }), midi);
      await expect(page.locator('.hud .count')).toHaveText(`${i + 2}/12`);
      await page.waitForTimeout(350);
    }
    await page.getByRole('button', { name: 'Quitter' }).click();
    await expect(page.getByText('Arrêté à 3 sur 12.')).toBeVisible();
    await page.reload();
    await page.getByRole('main').getByRole('button', { name: 'Reprendre' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reprendre' }).click();
    await page.getByRole('button', { name: 'Activer le micro' }).click();
    await expect(page.locator('.hud .count')).toHaveText('4/12');
    await expect.poll(async () => (await read(page, 'sessions')).length).toBe(1);
    const sessions = await read(page, 'sessions'), attempts = await read(page, 'attempts');
    expect(sessions[0]).toMatchObject({ completed: false, notes: 3 });
    expect(attempts.length).toBeGreaterThanOrEqual(3);
    expect(attempts[0]).toMatchObject({ v: 1, activity: 'hunt', session: sessions[0]!.session });
  });
});

test('données de la première version conservées après mise à jour', async ({ page }) => {
  await page.goto('./icon.svg');
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('cordelia', 1);
    open.onerror = () => reject(open.error);
    open.onupgradeneeded = () => {
      const d = open.result;
      d.createObjectStore('settings');
      d.createObjectStore('skills', { keyPath: 'id' });
      d.createObjectStore('lessons', { keyPath: 'id' });
      d.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true }).createIndex('ts', 'ts');
      d.createObjectStore('riffs', { keyPath: 'id', autoIncrement: true });
    };
    open.onsuccess = () => {
      const tx = open.result.transaction(['settings', 'skills', 'lessons', 'sessions', 'riffs'], 'readwrite'), now = Date.now();
      tx.objectStore('settings').put({ onboarded: true, dailyGoal: 30 }, 'main');
      for (const [id, mastery] of [['pos:1:0', 0.4], ['pos:2:1', 0.5], ['pos:3:2', 0.3], ['pos:6:0', 0.95]] as const) tx.objectStore('skills').put({ id, mastery, attempts: 12, correct: 8, ms: 1500, interval: 1, lastSeen: now - 4 * 86_400_000 });
      tx.objectStore('lessons').put({ id: 'w1-pouls', stars: 3, best: 1, plays: 2, completedAt: now });
      tx.objectStore('sessions').put({ ts: now, kind: 'tab', lessonId: 'w1-pouls', accuracy: 1, stars: 3, durationMs: 120_000, notes: 14 });
      tx.oncomplete = () => { open.result.close(); resolve(); };
    };
  }));
  await page.goto('./');
  await expect(page.getByRole('button', { name: /^Le pouls/ }).locator('em .won')).toHaveCount(3);
  await expect(page.getByText('Cases du manche')).toBeVisible();
  await expect(page.locator('.reviews')).toContainText('à retrouver après un délai');
  await page.getByRole('button', { name: 'Progrès' }).click();
  await expect(page.getByLabel('Objectif quotidien')).toHaveValue('30');
});

test('journal exporté en CSV, puis toutes les données effacées', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); });
  await enter(page, 'progres');
  await page.evaluate(() => new Promise<void>((resolve) => {
    const open = indexedDB.open('cordelia');
    open.onsuccess = () => {
      const tx = open.result.transaction('attempts', 'readwrite');
      tx.objectStore('attempts').put({ v: 1, ts: Date.now(), session: 's', activity: 'hunt', skills: ['pos:1:0'], evaluated: ['pos:1:0'], assistance: 'aucune', result: 'reussi', context: 'rappel', repetition: 1 });
      tx.oncomplete = () => { open.result.close(); resolve(); };
    };
  }));
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Journal détaillé/ }).click();
  const csv = readFileSync(await (await download).path(), 'utf8');
  expect(csv.split('\r\n')[1]).toContain('hunt');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Effacer mes données' }).click();
  await expect(page.locator('.backup [role=status]')).toContainText('effacées');
  expect(await read(page, 'attempts')).toEqual([]);
});
