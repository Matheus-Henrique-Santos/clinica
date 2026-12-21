import { expect, test } from '@playwright/test';
import { DEMO, login, shot, video } from './support.ts';

test('rejects a wrong password without leaving the login page', video('login-recusado'), async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Usuário ou e-mail').fill(DEMO.owner);
  await page.getByLabel('Senha').fill('senha-errada');
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page.getByText(/inválid|incorret/i)).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  await shot(page, 'login-senha-errada');
});

test('sends visitors to the login page and back to the dashboard after signing in', video('login-e-volta-ao-painel'), async ({ page }) => {
  await page.goto('/patients');
  await expect(page).toHaveURL(/\/login$/);

  await login(page, DEMO.owner);
  await expect(page.getByText(/toda a clínica$/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Agenda do dia' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Atendimentos nos próximos 7 dias' }).getByRole('button')).toHaveCount(7);
});
