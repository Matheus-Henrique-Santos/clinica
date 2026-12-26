import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { DEMO, finishedSessionWithoutRecord, login, shot, video } from './support.ts';

test('a professional writes and signs a pending evolution from the dashboard', video('evolucao-escrita-e-assinada'), async ({ page }) => {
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

test('reception sees the clinic agenda and issues a receipt, but not the pending records', video('agenda-da-recepcao-e-recibo'), async ({ page }) => {
  await login(page, DEMO.reception);

  await expect(page.getByText(/toda a clínica$/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Agenda do dia' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Evoluções pendentes' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Abrir agenda' }).click();
  await expect(page).toHaveURL(/\/appointments$/);
  await expect(page.locator('.fc')).toBeVisible();
  await shot(page, 'recepcao-agenda');

  // A finished session of last week: the ones the patient missed have no receipt.
  // The demo only books weekdays of the last 7 days, so on a Saturday last week
  // is empty and this week's Monday to Friday holds them instead.
  await page.getByRole('button', { name: 'Lista' }).click();
  await page.getByRole('button', { name: 'Período anterior' }).click();
  const details = page.getByRole('dialog');
  const receipt = details.getByRole('button', { name: 'Baixar recibo' });
  const titles = page.locator('.fc-list-event-title');
  const empty = page.getByText('Nenhum agendamento neste período');
  await expect(titles.first().or(empty)).toBeVisible();
  if (await empty.isVisible()) await page.getByRole('button', { name: 'Próximo período' }).click();
  await expect(titles.first()).toBeVisible();
  for (let row = 0; row < (await titles.count()); row++) {
    await titles.nth(row).click();
    await expect(details).toBeVisible();
    if (await receipt.isVisible()) break;
    await page.keyboard.press('Escape');
    await expect(details).toBeHidden();
  }
  await shot(page, 'sessao-realizada-recibo');

  const download = page.waitForEvent('download');
  await receipt.click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^recibo-\d{4}-\d{2}-\d{2}-[0-9A-F]{8}\.pdf$/);
  expect((await readFile(await file.path())).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  await expect(details.getByRole('alert')).toHaveCount(0);
});
