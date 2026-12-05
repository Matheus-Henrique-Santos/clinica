import { expect, test, type Page } from '@playwright/test';

/**
 * Walks the app as the local development user (Matheus / 123, created by the
 * seed outside production) on desktop and phone widths, saving one screenshot
 * per screen to test-results/tour for review.
 */
const PAGES = [
  { path: '/dashboard', name: 'painel' },
  { path: '/appointments', name: 'agenda' },
  { path: '/patients', name: 'pacientes' },
  { path: '/professionals', name: 'profissionais' },
  { path: '/evolutions', name: 'prontuarios' },
  { path: '/reports', name: 'relatorios' },
] as const;

async function signInAsDeveloper(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Usuário ou e-mail').fill('Matheus');
  await page.getByLabel('Senha').fill('123');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1, name: /, Matheus!$/ })).toBeVisible();
}

for (const viewport of [
  { label: 'desktop', width: 1366, height: 860 },
  { label: 'celular', width: 390, height: 844 },
]) {
  test(`developer login and main screens (${viewport.label})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await signInAsDeveloper(page);
    for (const { path, name } of PAGES) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      // Nothing may push the page sideways (a phone would scroll horizontally).
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow on ${path}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/tour/${viewport.label}-${name}.png`, fullPage: true });
    }

    expect(errors).toEqual([]);
  });
}
