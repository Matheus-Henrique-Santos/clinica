import { expect, test } from '@playwright/test';
import { loginAsDeveloper, shot, video } from './support.ts';

/**
 * Walks the app as the local development user (Matheus / 123, created by the
 * seed outside production) on desktop and phone widths, saving one screenshot
 * per screen for review (see `shot`).
 */
const PAGES = [
  { path: '/dashboard', name: 'painel' },
  { path: '/appointments', name: 'agenda' },
  { path: '/patients', name: 'pacientes' },
  { path: '/professionals', name: 'profissionais' },
  { path: '/evolutions', name: 'prontuarios' },
  { path: '/reports', name: 'relatorios' },
  { path: '/settings', name: 'configuracoes' },
] as const;

for (const viewport of [
  { label: 'desktop', name: 'computador', width: 1366, height: 860 },
  { label: 'celular', name: 'celular', width: 390, height: 844 },
]) {
  test(`developer login and main screens (${viewport.label})`, video(`todas-as-telas-no-${viewport.name}`), async ({ page }) => {
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await loginAsDeveloper(page);
    for (const { path, name } of PAGES) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      // Nothing may push the page sideways (a phone would scroll horizontally).
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow on ${path}`).toBeLessThanOrEqual(0);
      await shot(page, `${viewport.label}-${name}`);
    }

    // The interface font is really downloaded (a broken path silently falls back to a system font).
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', ''));
    });
    expect(fonts).toContain('Plus Jakarta Sans Variable');
    expect(errors).toEqual([]);
  });
}
