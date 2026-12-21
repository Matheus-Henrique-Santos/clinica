import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { API_URL, DEMO, DEV, login, loginAsDeveloper, shot, video } from './support.ts';

/** "YYYY-MM-DD" in the clinic's time zone, `days` from today. */
const clinicDay = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

test('the owner downloads the financial report of the last 30 days', video('relatorio-financeiro'), async ({ page }) => {
  await loginAsDeveloper(page);
  await page.goto('/reports');

  const card = page
    .locator('div')
    .filter({ has: page.getByRole('heading', { name: 'Relatório Financeiro' }) })
    .filter({ has: page.getByRole('button', { name: 'Excel' }) })
    .last();
  await expect(card.getByRole('button', { name: 'PDF' })).toBeDisabled();

  await page.getByLabel('Data Inicial').fill(clinicDay(-30));
  await page.getByLabel('Data Final').fill(clinicDay(0));
  await shot(page, 'relatorio-financeiro');

  // Real files, not an error body saved with the right extension.
  for (const [button, extension, signature] of [
    ['PDF', 'pdf', '%PDF-'],
    ['Excel', 'xlsx', 'PK'],
  ] as const) {
    const download = page.waitForEvent('download');
    await card.getByRole('button', { name: button }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(new RegExp(`^relatorio_financial_\\d+\\.${extension}$`));
    const content = await readFile(await file.path());
    expect(content.subarray(0, signature.length).toString('latin1')).toBe(signature);
    expect(content.length).toBeGreaterThan(1_000);
  }
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('reception has no revenue reports on screen', video('recepcao-sem-faturamento'), async ({ page }) => {
  await login(page, DEMO.reception);
  await page.goto('/reports');
  await expect(page.getByRole('heading', { name: 'Relatório de Agendamentos' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Relatório Financeiro' })).toHaveCount(0);
});

test('the API wants a token and keeps revenue for the owner', async ({ request }) => {
  const signIn = async (user: string, password: string) => {
    const response = await request.post(`${API_URL}/auth/login`, { data: { login: user, password } });
    expect(response.status()).toBe(201);
    const body = (await response.json()) as { access_token: string; user: { clinicId: string } };
    return { clinicId: body.user.clinicId, headers: { Authorization: `Bearer ${body.access_token}` } };
  };
  const owner = await signIn(DEV.login, DEV.password);
  const reception = await signIn(DEMO.reception, DEMO.password);
  const clinic = `${API_URL}/clinics/${owner.clinicId}`;
  const revenue = `${clinic}/reports/financial/pdf?startDate=${clinicDay(-30)}&endDate=${clinicDay(0)}`;

  expect((await request.get(`${clinic}/patients`)).status()).toBe(401);
  expect((await request.get(`${clinic}/patients`, { headers: owner.headers })).status()).toBe(200);
  expect((await request.get(revenue, { headers: owner.headers })).status()).toBe(200);
  expect((await request.get(revenue, { headers: reception.headers })).status()).toBe(403);
});
