import { expect, test } from '@playwright/test';
import { DEMO, login, shot } from './support.ts';

test('the owner registers a patient and finds them by name', async ({ page }) => {
  const surname = `Teste${Date.now()}`;
  await login(page, DEMO.owner);

  await page.getByRole('link', { name: 'Pacientes' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pacientes' })).toBeVisible();

  await page.getByRole('button', { name: 'Novo Paciente' }).click();
  const form = page.getByRole('dialog', { name: 'Novo Paciente' });
  await form.getByLabel('Nome', { exact: true }).fill('Helena');
  await form.getByLabel('Sobrenome').fill(surname);
  await form.getByLabel('Telefone').fill('(11) 98888-7777');
  await shot(page, 'paciente-cadastro');
  await form.getByRole('button', { name: 'Salvar' }).click();
  await expect(form).toBeHidden();

  await page.getByPlaceholder('Buscar por nome ou CPF...').fill(surname);
  await expect(page.getByText(`Helena ${surname}`)).toBeVisible();
  await shot(page, 'paciente-busca');

  await page.getByPlaceholder('Buscar por nome ou CPF...').fill('nome-que-nao-existe');
  await expect(page.getByText('Nenhum paciente encontrado')).toBeVisible();
});
