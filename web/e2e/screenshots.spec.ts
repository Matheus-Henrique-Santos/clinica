import { expect, test, type Page } from '@playwright/test';
import { DEMO, login } from './support.ts';

/**
 * Regenerates the README screenshots from the seeded demo clinic:
 * `npm run screenshots` (needs the same running stack as the e2e tests).
 */
const OUT = '../docs/screenshots';

test.use({ viewport: { width: 1440, height: 900 } });

async function shot(page: Page, name: string) {
  // Let fonts, charts and the calendar settle before capturing.
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

/** The demo clinic closes on weekends and holidays: goes to the next day with appointments. */
async function openBusyDay(page: Page) {
  const appointments = page.getByRole('list', { name: 'Atendimentos do dia' });
  const summary = page.getByRole('list', { name: 'Atendimentos nos próximos 7 dias' });
  await expect(summary).toBeVisible();
  for (let day = 0; day < 7 && !(await appointments.isVisible()); day++) {
    const loaded = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/dashboard') && response.ok());
    await page.getByRole('button', { name: 'Próximo dia' }).click();
    await loaded;
    await expect(page.getByText('Nada marcado.').or(appointments).first()).toBeVisible();
    await page.waitForTimeout(300);
  }
  await expect(appointments).toBeVisible();
  await page.mouse.move(0, 0);
}

test('dashboard and agenda @screenshots', async ({ page }) => {
  await login(page, DEMO.owner);
  await openBusyDay(page);
  await shot(page, 'painel');

  await page.getByRole('link', { name: 'Agenda', exact: true }).first().click();
  await expect(page.locator('.fc-timegrid')).toBeVisible();
  await shot(page, 'agenda');
});

test('record with the clinical assistant @screenshots', async ({ page }) => {
  await login(page, DEMO.professional);
  await page.getByRole('link', { name: 'Prontuários' }).first().click();
  await page.locator('a[href^="/patients/"][href$="/record"]').first().click();
  await expect(page.getByRole('tablist', { name: 'Seções do prontuário' })).toBeVisible();
  await shot(page, 'prontuario');
});

test.describe('dark mode', () => {
  test.use({ colorScheme: 'dark' });

  test('dashboard in dark mode @screenshots', async ({ page }) => {
    await login(page, DEMO.professional);
    await openBusyDay(page);
    await expect(page.getByRole('heading', { name: 'Evoluções pendentes' })).toBeVisible();
    await shot(page, 'painel-escuro');
  });
});
