import { expect, test } from '@playwright/test';

test('toucher : les boutons répondent à de vrais événements tactiles', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { seen: string[] }).seen = seen;
    for (const t of ['touchstart', 'touchend', 'click']) document.addEventListener(t, (e) => seen.push(`${t}:${(e as PointerEvent).pointerType ?? ''}`), true);
  });
  await page.getByRole('button', { name: /Continuer dans/ }).tap();
  const nav = page.getByRole('navigation', { name: 'Navigation' });
  await expect(nav).toBeVisible();
  expect((await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).join(' ')).toContain('touchstart');
  for (const [tab, screen] of [['Studio', 'Métronome'], ['Progrès', 'Sauvegarde'], ['Parcours', 'Les six cordes']] as const) {
    await nav.getByRole('button', { name: tab }).tap();
    await expect(page.locator('main')).toContainText(screen);
  }
  await page.getByRole('button', { name: /^Les six cordes/ }).tap();
  await expect(page.getByRole('button', { name: 'Commencer' })).toBeVisible();
});
