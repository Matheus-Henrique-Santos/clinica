import AxeBuilder from '@axe-core/playwright';
import { expect, type Browser, type Page, type TestInfo } from '@playwright/test';

/** Set by `dev.sh validate video` (see playwright.config.ts). */
export const RECORDING = process.env.VALIDATE_VIDEO === '1';

/** Name of the flow's video, in Portuguese (validate.mjs: videos/01-login-recusado.webm). */
export function video(name: string) {
  return { annotation: { type: 'video', description: name } };
}

/** Someone else in another browser. Their video, when recording, joins the one of the flow. */
export async function openAnother(browser: Browser, info: TestInfo, who: string) {
  const context = await browser.newContext(RECORDING ? { recordVideo: { dir: info.outputPath(who) } } : {});
  const page = await context.newPage();
  const close = async () => {
    const recorded = page.video();
    await context.close();
    if (recorded) await info.attach(`video-${who}`, { path: await recorded.path(), contentType: 'video/webm' });
  };
  return { page, close };
}

/** Accounts created by the demo seed (src/database/seeds/demo.seed.ts). */
export const DEMO = {
  owner: 'dona@controlador-agendas.local',
  reception: 'recepcao@controlador-agendas.local',
  professional: 'rafael@controlador-agendas.local',
  password: 'controlador-agendas-demo',
} as const;

export async function login(page: Page, email: string, password: string = DEMO.password) {
  await page.goto('/login');
  await page.getByLabel('Usuário ou e-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite), / })).toBeVisible();
}

export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:8040';

/** The local development user, created by the seed outside production. */
export const DEV = { login: 'Matheus', password: '123' } as const;

export async function loginAsDeveloper(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Usuário ou e-mail').fill(DEV.login);
  await page.getByLabel('Senha').fill(DEV.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1, name: /, Matheus!$/ })).toBeVisible();
}

/**
 * Full-page screenshot for review: test-results/tour (a CI artifact) or, with
 * `dev.sh validate`, the report folder (SHOTS_DIR = validacao/<date>/screenshots).
 *
 * Every screen captured is also checked for accessibility, in the state it is in. The unit
 * tests already run axe on the components, but contrast and scrolling need the real page.
 */
export async function shot(page: Page, name: string) {
  // A full-page capture and the audit would make the video jump: the screen only holds still.
  if (RECORDING) return page.waitForTimeout(1_500);
  await page.screenshot({ path: `${process.env.SHOTS_DIR ?? 'test-results/tour'}/${name}.png`, fullPage: true });
  await expectAccessible(page, name);
}

/**
 * No WCAG 2.1 A/AA violation that axe-core can detect. Soft, so that one run reports the
 * problems of every screen instead of only the first.
 */
async function expectAccessible(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const problems = violations.flatMap(({ id, impact, nodes }) =>
    nodes.map((node) => `${id} (${impact}) ${node.target.join(' ')}: ${node.any[0]?.message ?? node.failureSummary}`),
  );
  expect.soft(problems, `accessibility of ${screen}`).toEqual([]);
}

interface Session {
  token: string;
  clinicId: string;
}

async function call<T>(method: string, path: string, token: string | null, body?: unknown): Promise<{ status: number; body: T }> {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as T };
}

export async function apiLogin(email: string): Promise<Session> {
  const { status, body } = await call<{ access_token: string; user: { clinicId: string } }>('POST', '/auth/login', null, {
    email,
    password: DEMO.password,
  });
  expect(status).toBe(201);
  return { token: body.access_token, clinicId: body.user.clinicId };
}

/**
 * Gives the test its own patient with a finished, unrecorded session with
 * Rafael in the last few days, so it never depends on (or uses up) the seed
 * and can be retried. Returns the patient's unique name.
 */
export async function finishedSessionWithoutRecord(): Promise<string> {
  const owner = await apiLogin(DEMO.owner);
  const base = `/clinics/${owner.clinicId}`;
  const lastName = `E2E ${Date.now()}`;

  const patient = await call<{ id: string }>('POST', `${base}/patients`, owner.token, { firstName: 'Ícaro', lastName });
  expect(patient.status).toBe(201);
  const professionals = await call<Array<{ id: string; email: string }>>('GET', `${base}/professionals`, owner.token);
  const rafael = professionals.body.find((p) => p.email === DEMO.professional);
  expect(rafael).toBeDefined();

  // The most recent open day and free hour (weekends, holidays and the
  // seeded slots answer 4xx and are skipped).
  const today = new Date();
  // The dashboard lists the last 14 days of unrecorded sessions.
  for (let back = 0; back < 14; back++) {
    const day = new Date(today.getTime() - back * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    for (const hour of ['09', '11', '15', '13', '12', '10', '14', '16', '17', '08']) {
      // Only a session that has started can be marked as done.
      if (new Date(`${day}T${hour}:00:00-03:00`).getTime() > Date.now()) continue;
      const booked = await call<{ id: string }>('POST', `${base}/appointments`, owner.token, {
        professionalId: rafael!.id,
        patientId: patient.body.id,
        startTime: `${day}T${hour}:00:00-03:00`,
        endTime: `${day}T${hour}:50:00-03:00`,
      });
      if (booked.status !== 201) continue;
      for (const status of ['confirmed', 'completed']) {
        const changed = await call('PUT', `${base}/appointments/${booked.body.id}/status`, owner.token, { status });
        expect(changed.status).toBe(200);
      }
      return `Ícaro ${lastName}`;
    }
  }
  throw new Error('Nenhum horário livre para Rafael nas últimas duas semanas (recrie o banco com ./dev.sh reset)');
}

/**
 * Books Rafael for a new patient on the next open weekday (within two weeks)
 * at a round hour of the clinic's clock. Returns the patient's name, the day
 * ("YYYY-MM-DD", São Paulo), the hour ("14") and `cancel`, which frees the slot
 * again: a developer's database is used by many runs.
 */
export async function upcomingAppointment(): Promise<{
  patientName: string;
  day: string;
  hour: string;
  cancel: () => Promise<void>;
}> {
  const owner = await apiLogin(DEMO.owner);
  const base = `/clinics/${owner.clinicId}`;
  const lastName = `Fuso ${Date.now()}`;

  const patient = await call<{ id: string }>('POST', `${base}/patients`, owner.token, { firstName: 'Iara', lastName });
  expect(patient.status).toBe(201);
  const professionals = await call<Array<{ id: string; email: string }>>('GET', `${base}/professionals`, owner.token);
  const rafael = professionals.body.find((p) => p.email === DEMO.professional);
  expect(rafael).toBeDefined();

  const now = Date.now();
  for (let ahead = 1; ahead <= 14; ahead++) {
    const day = new Date(now + ahead * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    for (const hour of ['14', '15', '16', '10', '11']) {
      const booked = await call<{ id: string }>('POST', `${base}/appointments`, owner.token, {
        professionalId: rafael!.id,
        patientId: patient.body.id,
        startTime: `${day}T${hour}:00:00-03:00`,
        endTime: `${day}T${hour}:50:00-03:00`,
      });
      if (booked.status !== 201) continue;
      const cancel = async () => {
        const path = `${base}/appointments/${booked.body.id}/status`;
        expect((await call('PUT', path, owner.token, { status: 'cancelled' })).status).toBe(200);
      };
      return { patientName: `Iara ${lastName}`, day, hour, cancel };
    }
  }
  throw new Error('Nenhum horário livre para Rafael nas próximas duas semanas (recrie o banco com ./dev.sh reset)');
}
