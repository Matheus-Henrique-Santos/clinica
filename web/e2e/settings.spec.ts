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

test('the price of an appointment type comes filled in when booking', async ({ page }) => {
  await loginAsDeveloper(page);
  const setPrice = async (price: string) => {
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Editar Retorno' }).click();
    const field = page.getByLabel(/^Valor padrão/);
    const before = await field.inputValue();
    await field.fill(price);
    if (price === '1.234,50') await shot(page, 'configuracoes-tipo-de-atendimento');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Tipo de atendimento atualizado')).toBeVisible();
    return before;
  };

  const before = await setPrice('1.234,50');
  try {
    await expect(page.getByText('30 min · R$ 1.234,50')).toBeVisible();
    await page.goto('/appointments');
    await page.getByRole('button', { name: 'Novo agendamento' }).click();
    await page.getByLabel('Tipo de atendimento').selectOption({ label: 'Retorno' });
    await expect(page.getByLabel(/^Duração/)).toHaveValue('30');
    await expect(page.getByLabel(/^Valor da sessão/)).toHaveValue('1.234,50');
  } finally {
    // The demo clinic is the developer's own: leave it as it was.
    await setPrice(before);
  }
});

test('reception is taken away from the settings', async ({ page }) => {
  await login(page, DEMO.reception);
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/dashboard$/);
});
