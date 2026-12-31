import { expect, test, type APIRequestContext } from '@playwright/test';
import { API_URL, openAnother, shot, video } from './support.ts';

const PASSWORD = 'senha-forte-123';

/** A clinic of its own, so closing it touches nobody else's tests. */
async function clinicWithTeam(request: APIRequestContext) {
  const stamp = Date.now();
  const email = `dono.${stamp}@example.test`;
  const registered = await request.post(`${API_URL}/auth/register`, {
    data: { email, password: PASSWORD, firstName: 'Dona', lastName: 'Encerra' },
  });
  expect(registered.status()).toBe(201);
  const owner = { Authorization: `Bearer ${(await registered.json()).access_token}` };
  const name = `Clínica Fecha ${stamp}`;
  const clinic = await (await request.post(`${API_URL}/clinics`, { headers: owner, data: { name } })).json();

  const staffEmail = `fisio.${stamp}@example.test`;
  const hired = await request.post(`${API_URL}/clinics/${clinic.id}/professionals`, {
    headers: owner,
    data: { firstName: 'Ana', lastName: 'Fisio', specialty: 'Pilates', email: staffEmail },
  });
  expect(hired.status()).toBe(201);
  const { tempPassword } = await hired.json();
  const first = await (await request.post(`${API_URL}/auth/login`, { data: { login: staffEmail, password: tempPassword } })).json();
  const changed = await request.post(`${API_URL}/auth/password`, {
    headers: { Authorization: `Bearer ${first.access_token}` },
    data: { currentPassword: tempPassword, newPassword: 'senha-da-ana-1' },
  });
  expect(changed.status()).toBe(200);
  return { email, name, staffEmail, staffPassword: 'senha-da-ana-1', clinicId: clinic.id as string, owner };
}

test('the owner closes the clinic from the settings and reopens it', video('encerrar-clinica'), async ({ page, browser, request }, info) => {
  const { email, name, staffEmail, staffPassword } = await clinicWithTeam(request);

  await page.goto('/login');
  await page.getByLabel('Usuário ou e-mail').fill(email);
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('link', { name: 'Configurações' }).click();

  const zone = page.getByRole('region', { name: 'Encerrar clínica' });
  await expect(zone.getByText(/perde o acesso na hora/)).toBeVisible();
  await zone.getByRole('button', { name: 'Encerrar clínica…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Encerrar a clínica?' });
  const confirm = dialog.getByRole('button', { name: 'Encerrar clínica' });
  await dialog.getByLabel(/^Nome da clínica/).fill(`${name} X`);
  await dialog.getByLabel(/^Sua senha/).fill('nao-e-esta');
  await confirm.click();
  await expect(dialog.getByText(`O nome não confere. Digite “${name}”.`)).toBeVisible();
  await dialog.getByLabel(/^Nome da clínica/).fill(name.toUpperCase());
  await confirm.click();
  await expect(dialog.getByText('A senha não confere')).toBeVisible();
  await shot(page, 'configuracoes-encerrar-clinica');

  await dialog.getByLabel(/^Sua senha/).fill(PASSWORD);
  await confirm.click();
  await expect(page).toHaveURL(/\/clinic\/setup$/);
  const reopen = page.getByRole('button', { name: `Reabrir clínica ${name}` });
  await expect(reopen).toBeVisible();
  await expect(page.getByText(/Você encerrou a clínica/)).toBeVisible();
  await shot(page, 'clinica-encerrada-dono');

  // Whoever worked there learns why they are out.
  const { page: staff, close: closeStaff } = await openAnother(browser, info, 'profissional');
  await staff.goto('/login');
  await staff.getByLabel('Usuário ou e-mail').fill(staffEmail);
  await staff.getByLabel('Senha').fill(staffPassword);
  await staff.getByRole('button', { name: 'Entrar' }).click();
  await expect(staff).toHaveURL(/\/clinic\/setup$/);
  await expect(staff.getByText(/foi encerrada por quem a administra/)).toBeVisible();
  await expect(staff.getByRole('button', { name: /Reabrir/ })).toHaveCount(0);
  await shot(staff, 'clinica-encerrada-equipe');

  await reopen.click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText(`${name}: 1 pessoa da equipe voltou com o mesmo acesso.`)).toBeVisible();

  await staff.goto('/dashboard');
  await expect(staff).toHaveURL(/\/dashboard$/);
  await closeStaff();

  // On a phone the notice and its button fit the screen.
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/settings');
  await page.getByRole('region', { name: 'Encerrar clínica' }).getByRole('button', { name: 'Encerrar clínica…' }).click();
  await expect(page.getByRole('dialog').getByLabel(/^Nome da clínica/)).toBeFocused();
  await page.waitForTimeout(300);
  await shot(page, 'configuracoes-encerrar-clinica-celular');
  await page.getByRole('dialog').getByLabel(/^Nome da clínica/).fill(name);
  await page.getByRole('dialog').getByLabel(/^Sua senha/).fill(PASSWORD);
  await page.getByRole('dialog').getByRole('button', { name: 'Encerrar clínica' }).click();
  await expect(page).toHaveURL(/\/clinic\/setup$/);
  await expect(reopen).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await shot(page, 'clinica-encerrada-dono-celular');
});

test('whoever is signed in when the owner closes the clinic is taken to why', async ({ page, request }) => {
  const { name, staffEmail, staffPassword, clinicId, owner } = await clinicWithTeam(request);

  await page.goto('/login');
  await page.getByLabel('Usuário ou e-mail').fill(staffEmail);
  await page.getByLabel('Senha').fill(staffPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  // Closed in another tab, while this screen still believes in the clinic.
  const closed = await request.post(`${API_URL}/clinics/${clinicId}/close`, { headers: owner, data: { name, password: PASSWORD } });
  expect(closed.status()).toBe(200);

  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Pacientes' }).click();
  await expect(page).toHaveURL(/\/clinic\/setup$/);
  await expect(page.getByText(/foi encerrada por quem a administra/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Reabrir/ })).toHaveCount(0);
  await shot(page, 'clinica-encerrada-equipe-logada');
});
