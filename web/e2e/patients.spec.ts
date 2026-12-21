import { expect, test } from '@playwright/test';
import { DEMO, login, shot, video } from './support.ts';

test('the owner registers a patient and finds them by name', video('cadastro-e-busca-de-paciente'), async ({ page }) => {
  const surname = `Teste${Date.now()}`;
  await login(page, DEMO.owner);

  await page.getByRole('link', { name: 'Pacientes' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Pacientes' })).toBeVisible();

  await page.getByRole('button', { name: 'Novo Paciente' }).click();
  const form = page.getByRole('dialog', { name: 'Novo Paciente' });

  // Nothing filled in: the focus goes to the field that has to be fixed, with its message.
  await form.getByRole('button', { name: 'Salvar' }).click();
  const firstName = form.getByLabel('Nome', { exact: true });
  await expect(firstName).toBeFocused();
  await expect(firstName).toHaveAttribute('aria-invalid', 'true');
  await expect(firstName).toHaveAccessibleDescription('Nome obrigatório');
  await shot(page, 'paciente-erro');

  await firstName.fill('Helena');
  await form.getByLabel('Sobrenome').fill(surname);
  await form.getByLabel('Telefone').fill('(11) 98888-7777');
  await shot(page, 'paciente-cadastro');
  await form.getByRole('button', { name: 'Salvar' }).click();
  await expect(form).toBeHidden();

  await page.getByLabel('Buscar paciente por nome, CPF ou telefone').fill(surname);
  await expect(page.getByText(`Helena ${surname}`)).toBeVisible();
  await shot(page, 'paciente-busca');

  await page.getByLabel('Buscar paciente por nome, CPF ou telefone').fill('nome-que-nao-existe');
  await expect(page.getByText('Nenhum paciente encontrado')).toBeVisible();
});
