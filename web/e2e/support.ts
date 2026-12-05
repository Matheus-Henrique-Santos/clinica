import { expect, type Page } from '@playwright/test';

/** Accounts created by the demo seed (src/database/seeds/demo.seed.ts). */
export const DEMO = {
  owner: 'dona@zenfisio.local',
  reception: 'recepcao@zenfisio.local',
  professional: 'rafael@zenfisio.local',
  password: 'zenfisio-demo',
} as const;

export async function login(page: Page, email: string, password: string = DEMO.password) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite), / })).toBeVisible();
}
