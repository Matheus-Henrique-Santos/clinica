import { expect, test } from '@playwright/test';
import { DEMO, login, loginAsDeveloper, openAnother, shot, upcomingAppointment, video } from './support.ts';

test('the owner gives a reception login, which works until it is removed', video('acesso-da-recepcao'), async ({ page, browser }, info) => {
  const lastName = `E2E ${Date.now()}`;
  const email = `recepcao.${Date.now()}@example.test`;
  await loginAsDeveloper(page);
  await page.getByRole('link', { name: 'Configurações' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Configurações' })).toBeVisible();

  await page.getByRole('button', { name: 'Novo acesso' }).click();
  await page.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(page.getByRole('dialog').getByLabel(/^Nome/)).toBeFocused();
  await page.getByRole('dialog').getByLabel(/^Nome/).fill('Rita');
  await page.getByRole('dialog').getByLabel(/^Sobrenome/).fill(lastName);
  await page.getByRole('dialog').getByLabel(/^E-mail/).fill(email);
  await shot(page, 'configuracoes-novo-acesso');
  await page.getByRole('button', { name: 'Criar acesso' }).click();

  const dialog = page.getByRole('dialog', { name: 'Senha de acesso' });
  const password = (await dialog.locator('code').innerText()).trim();
  expect(password).toMatch(/^[0-9a-f]{12}$/);
  await shot(page, 'configuracoes-senha');
  await dialog.getByRole('button', { name: 'Já anotei' }).click();

  const { page: desk, close: closeDesk } = await openAnother(browser, info, 'recepcao');
  const enter = async (secret: string) => {
    await desk.goto('/login');
    await desk.getByLabel('Usuário ou e-mail').fill(email);
    await desk.getByLabel('Senha').fill(secret);
    await desk.getByRole('button', { name: 'Entrar' }).click();
  };
  // The owner knows this password: it opens nothing until Rita creates her own.
  await enter(password);
  await expect(desk.getByRole('heading', { level: 1, name: 'Crie a sua senha' })).toBeVisible();
  await desk.goto('/patients');
  await expect(desk).toHaveURL(/\/password$/);
  await desk.getByLabel(/^Senha provisória/).fill(password);
  await desk.getByLabel(/^Nova senha/).fill('senha-da-rita');
  await desk.getByLabel(/^Repita a nova senha/).fill('senha-da-rita');
  await shot(desk, 'primeiro-acesso');
  await desk.getByRole('button', { name: 'Salvar e entrar' }).click();
  await expect(desk).toHaveURL(/\/dashboard$/);
  await desk.getByRole('link', { name: 'Trocar senha' }).click();
  await expect(desk.getByRole('heading', { level: 1, name: 'Trocar senha' })).toBeVisible();
  await shot(desk, 'trocar-senha');
  await desk.goto('/professionals');
  await expect(desk.getByRole('heading', { level: 1, name: 'Profissionais' })).toBeVisible();
  await expect(desk.getByRole('button', { name: 'Novo Profissional' })).toHaveCount(0);

  await page.getByRole('button', { name: `Remover acesso de Rita ${lastName}` }).click();
  await page.getByRole('button', { name: 'Remover', exact: true }).click();
  await expect(page.getByText(email)).toHaveCount(0);
  // The session that was open loses the clinic on its next request.
  await desk.goto('/patients');
  await expect(desk).toHaveURL(/\/clinic\/setup$/);
  await closeDesk();
});

test('the price of an appointment type comes filled in when booking', video('valor-do-tipo-de-atendimento'), async ({ page }) => {
  await loginAsDeveloper(page);
  const setPrice = async (price: string) => {
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Editar Retorno' }).click();
    const field = page.getByRole('dialog').getByLabel(/^Valor padrão/);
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
    await expect(page.getByRole('dialog').getByLabel(/^Duração/)).toHaveValue('30');
    await expect(page.getByRole('dialog').getByLabel(/^Valor da sessão/)).toHaveValue('1.234,50');
  } finally {
    // The demo clinic is the developer's own: leave it as it was.
    await setPrice(before);
  }
});

test('a closed day registered by the owner blocks the agenda until it is removed', video('dia-fechado'), async ({ page }) => {
  await loginAsDeveloper(page);
  const name = `Reforma E2E ${Date.now()}`;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  await page.goto('/settings');
  await expect(page.getByLabel(/^Nome da clínica/)).not.toBeEmpty();
  await page.getByRole('button', { name: 'Novo dia fechado' }).click();
  await page.getByRole('dialog').getByLabel(/^Nome/).fill(name);
  await page.getByRole('dialog').getByLabel(/^Primeiro dia/).fill(today);
  await shot(page, 'configuracoes-dia-fechado');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('button', { name: `Remover ${name}` })).toBeVisible();
  try {
    await page.getByRole('link', { name: 'Agenda', exact: true }).click();
    await expect(page.getByText(name).first()).toBeVisible();
  } finally {
    await page.goto('/settings');
    await page.getByRole('button', { name: `Remover ${name}` }).click();
    await page.getByRole('button', { name: 'Remover', exact: true }).click();
    await expect(page.getByText('Dia fechado removido')).toBeVisible();
  }
  await expect(page.getByText(name)).toHaveCount(0);
});

test("the reception registers a professional's absence, which warns about the booked appointments", video('ausencia-do-profissional'), async ({ page }) => {
  // Rafael has an appointment on that day: the absence does not cancel it.
  const { day, cancel } = await upcomingAppointment();
  const reason = `Curso E2E ${Date.now()}`;
  try {
    await login(page, DEMO.reception);
    await page.getByRole('link', { name: 'Profissionais' }).click();
    await page.getByRole('button', { name: /^Ausências de Rafael / }).click();
    await page.getByRole('button', { name: 'Nova ausência' }).click();
    const form = page.getByRole('dialog', { name: 'Nova ausência' });
    await form.getByLabel(/^Primeiro dia/).fill(day);
    await form.getByLabel(/^Motivo/).fill(reason);
    await shot(page, 'profissionais-nova-ausencia');
    await form.getByRole('button', { name: 'Salvar' }).click();
    const remove = page.getByRole('button', { name: `Remover ${reason}` });
    let agenda = '';
    try {
      await expect(page.getByRole('status').getByText(/já marcadas? ca(i|em) na ausência/)).toContainText(reason);
      await expect(remove).toContainText('Remover');
      // The notice opens the agenda on the day of the first booked session.
      const link = page.getByRole('status').getByRole('link', { name: /^Ver (a primeira )?na agenda/ });
      agenda = (await link.getAttribute('href')) ?? '';
      expect(agenda).toContain(`date=${day}`);
      await shot(page, 'profissionais-ausencias');
    } finally {
      // Other runs book Rafael in the same database.
      await remove.click();
      await page.getByRole('dialog', { name: 'Remover ausência' }).getByRole('button', { name: 'Remover' }).click();
      await expect(page.getByText('Ausência removida')).toBeVisible();
    }
    await expect(remove).toHaveCount(0);

    await page.goto(agenda);
    await expect(page.getByRole('button', { name: 'Dia' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.ca-event--focus')).toHaveCount(1);
    await expect(page.locator('.ca-event--focus')).toBeVisible();
    await shot(page, 'agenda-sessao-da-ausencia');
  } finally {
    await cancel();
  }
});

test('reception keeps types and closed days in the settings; a professional is taken away', video('configuracoes-por-papel'), async ({ page, browser }, info) => {
  await login(page, DEMO.reception);
  await page.getByRole('link', { name: 'Configurações' }).click();
  await expect(page.getByRole('button', { name: 'Novo dia fechado' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar Retorno' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novo acesso' })).toHaveCount(0);
  await expect(page.getByLabel(/^Nome da clínica/)).toHaveCount(0);
  await shot(page, 'configuracoes-recepcao');

  const { page: physio, close: closePhysio } = await openAnother(browser, info, 'profissional');
  await login(physio, DEMO.professional);
  await expect(physio.getByRole('link', { name: 'Configurações' })).toHaveCount(0);
  await physio.goto('/settings');
  await expect(physio).toHaveURL(/\/dashboard$/);
  await closePhysio();
});
