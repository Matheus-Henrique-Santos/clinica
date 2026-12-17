import { expect, test } from '@playwright/test';
import { DEMO, finishedSessionWithoutRecord, login, shot } from './support.ts';

test('a professional writes and signs a pending evolution from the dashboard', async ({ page }) => {
  const patientName = await finishedSessionWithoutRecord();
  await login(page, DEMO.professional);
  await expect(page.getByText(/sua agenda$/)).toBeVisible();

  const pending = page.getByRole('region', { name: 'Evoluções pendentes' });
  const item = pending.getByRole('link', { name: new RegExp(patientName) });
  await expect(item).toContainText('Sem registro');
  await item.click();
  await expect(page).toHaveURL(/\/patients\/[^/]+\/record/);

  // The link carries the appointment, so the editor opens on it directly.
  const editor = page.getByRole('dialog');
  await expect(editor).toBeVisible();
  await editor.getByLabel('S · Subjetivo').fill('Dor lombar 3/10, melhor que na última sessão.');
  await editor.getByLabel('P · Plano').fill('Manter fortalecimento de core e mobilidade.');
  await shot(page, 'prontuario-evolucao');
  await editor.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByText('Evolução salva como rascunho')).toBeVisible();
  await expect(editor).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: patientName })).toBeVisible();

  // The patient is new, so this draft is the only record on the page.
  await page.getByRole('button', { name: 'Assinar', exact: true }).click();
  await page.getByRole('button', { name: 'Assinar agora' }).click();
  await expect(page.getByText('Registro assinado')).toBeVisible();
  await shot(page, 'prontuario-assinado');

  await page.getByRole('link', { name: 'Painel' }).first().click();
  await expect(pending).toBeVisible();
  await expect(item).toHaveCount(0);
});

test('reception sees the clinic agenda but not the pending records', async ({ page }) => {
  await login(page, DEMO.reception);

  await expect(page.getByText(/toda a clínica$/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Agenda do dia' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Evoluções pendentes' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Abrir agenda' }).click();
  await expect(page).toHaveURL(/\/appointments$/);
  await expect(page.locator('.fc')).toBeVisible();
  await shot(page, 'recepcao-agenda');
});
