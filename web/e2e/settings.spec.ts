import { expect, test } from '@playwright/test';
import { DEMO, login, loginAsDeveloper, shot } from './support.ts';

test('the owner gives a reception login, which works until it is removed', async ({ page, browser }) => {
  const lastName = `E2E ${Date.now()}`;
  const email = `recepcao.${Date.now()}@example.test`;
  await loginAsDeveloper(page);
  await page.getByRole('link', { name: 'Configurações' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Configurações' })).toBeVisible();

  await page.getByRole('button', { name: 'Novo acesso' }).click();
  await page.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(page.getByLabel(/^Nome/)).toBeFocused();
  await page.getByLabel(/^Nome/).fill('Rita');
  await page.getByLabel(/^Sobrenome/).fill(lastName);
  await page.getByLabel(/^E-mail/).fill(email);
  await shot(page, 'configuracoes-novo-acesso');
  await page.getByRole('button', { name: 'Criar acesso' }).click();

  const dialog = page.getByRole('dialog', { name: 'Senha de acesso' });
  const password = (await dialog.locator('code').innerText()).trim();
  expect(password).toMatch(/^[0-9a-f]{12}$/);
  await shot(page, 'configuracoes-senha');
  await dialog.getByRole('button', { name: 'Já anotei' }).click();

  const desk = await browser.newPage();
  await login(desk, email, password);
  await expect(desk.getByRole('link', { name: 'Configurações' })).toHaveCount(0);
  await desk.goto('/professionals');
  await expect(desk.getByRole('heading', { level: 1, name: 'Profissionais' })).toBeVisible();
  await expect(desk.getByRole('button', { name: 'Novo Profissional' })).toHaveCount(0);
  await desk.goto('/settings');
  await expect(desk).toHaveURL(/\/dashboard$/);

  await page.getByRole('button', { name: `Remover acesso de Rita ${lastName}` }).click();
  await page.getByRole('button', { name: 'Remover', exact: true }).click();
  await expect(page.getByText(email)).toHaveCount(0);
  // The session that was open loses the clinic on its next request.
  await desk.goto('/patients');
  await expect(desk).toHaveURL(/\/clinic\/setup$/);
  await desk.close();
});

test('reception is taken away from the settings', async ({ page }) => {
  await login(page, DEMO.reception);
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/dashboard$/);
});
