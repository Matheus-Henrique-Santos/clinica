import { DataSource } from 'typeorm';
import { DEMO_PASSWORD, seedDemoData } from '../src/database/seeds/demo.seed';
import { createTestApp, TestApp } from './support/test-app';

describe('Sign-in throttling and owner-only revenue reports (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t?.close();
  });

  async function signIn(login: string, password: string) {
    return t.http().post('/auth/login').send({ login, password });
  }

  it('answers 429 after 10 attempts for the same account, without locking other accounts', async () => {
    for (let attempt = 1; attempt <= 10; attempt++) {
      await signIn('Alvo@Example.test', 'errada').then((r) =>
        expect(r.status).toBe(401),
      );
    }

    const blocked = await signIn('alvo@example.test', 'errada');
    expect(blocked.status).toBe(429);
    expect((blocked.body as { message: string }).message).toContain(
      'Muitas tentativas',
    );

    // Another account from the same address is still answered normally.
    await signIn('outra@example.test', 'errada').then((r) =>
      expect(r.status).toBe(401),
    );
  });

  it('keeps financial and per-professional reports for the owner', async () => {
    const { clinicId } = await seedDemoData(t.app.get(DataSource));
    const tokenOf = async (email: string) => {
      const response = await signIn(email, DEMO_PASSWORD);
      expect(response.status).toBe(201);
      return `Bearer ${(response.body as { access_token: string }).access_token}`;
    };
    const reception = await tokenOf('recepcao@zenfisio.local');
    const owner = await tokenOf('dona@zenfisio.local');
    const period = 'startDate=2026-01-01&endDate=2026-12-31';
    const base = `/clinics/${clinicId}/reports`;

    for (const path of [
      'financial/excel',
      'financial/pdf',
      'professionals/excel',
      'professionals/pdf',
    ]) {
      await t
        .http()
        .get(`${base}/${path}?${period}`)
        .set({ Authorization: reception })
        .expect(403);
    }
    await t
      .http()
      .get(`${base}/appointments/excel?${period}`)
      .set({ Authorization: reception })
      .expect(200);
    await t
      .http()
      .get(`${base}/financial/excel?${period}`)
      .set({ Authorization: owner })
      .expect(200);
  });
});
