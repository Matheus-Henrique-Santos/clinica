import { expect, test } from '@playwright/test';
import { DEMO, login } from './support.ts';

test('a professional writes and signs a pending evolution from the dashboard', async ({ page }) => {
  await login(page, DEMO.professional);
  await expect(page.getByText(/sua agenda$/)).toBeVisible();

  const pending = page.getByRole('heading', { name: 'Evoluções pendentes' }).locator('xpath=ancestor::div[contains(@class,"rounded-card")][1]');
  const items = pending.getByRole('link');
  const before = await items.count();
  expect(before).toBeGreaterThan(0);

  await items.first().click();
  await expect(page).toHaveURL(/\/patients\/[^/]+\/record/);

  // The link carries the appointment, so the editor opens on it directly.
  const editor = page.getByRole('dialog');
  await expect(editor).toBeVisible();
  await editor.getByLabel('S · Subjetivo').fill('Dor lombar 3/10, melhor que na última sessão.');
  await editor.getByLabel('P · Plano').fill('Manter fortalecimento de core e mobilidade.');
  await editor.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByText('Evolução salva como rascunho')).toBeVisible();
  await expect(editor).toBeHidden();

  await page.getByRole('button', { name: 'Assinar', exact: true }).first().click();
  await page.getByRole('button', { name: 'Assinar agora' }).click();
  await expect(page.getByText('Registro assinado')).toBeVisible();

  await page.getByRole('link', { name: 'Painel' }).first().click();
  await expect(page.getByRole('heading', { name: 'Evoluções pendentes' })).toBeVisible();
  await expect(items).toHaveCount(before - 1);
});

test('reception sees the clinic agenda but not the pending records', async ({ page }) => {
  await login(page, DEMO.reception);

  await expect(page.getByText(/toda a clínica$/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Agenda do dia' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Evoluções pendentes' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Abrir agenda' }).click();
  await expect(page).toHaveURL(/\/appointments$/);
  await expect(page.locator('.fc')).toBeVisible();
});
