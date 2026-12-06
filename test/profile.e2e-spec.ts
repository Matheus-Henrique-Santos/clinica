import { createTestApp, signUp, TestApp } from './support/test-app';

/** GET /auth/profile tells the screens which clock to show dates on. */
describe('Profile (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  const profile = async (token: string) =>
    (
      await t
        .http()
        .get('/auth/profile')
        .set({ Authorization: `Bearer ${token}` })
        .expect(200)
    ).body as {
      user: { id: string; clinicId: string | null };
      timeZone: string;
    };

  it('answers São Paulo before the clinic exists and the clinic zone after', async () => {
    const owner = await signUp(t, 'Fuso');
    expect((await profile(owner.token)).timeZone).toBe('America/Sao_Paulo');

    await t
      .http()
      .post('/clinics')
      .set({ Authorization: `Bearer ${owner.token}` })
      .send({ name: 'Clínica Manaus', timeZone: 'America/Manaus' })
      .expect(201);

    const body = await profile(owner.token);
    expect(body.user.id).toBe(owner.userId);
    expect(body.user.clinicId).not.toBeNull();
    expect(body.timeZone).toBe('America/Manaus');

    // The login answer carries it too, so no screen starts on São Paulo.
    const login = await t
      .http()
      .post('/auth/login')
      .send({ login: owner.email, password: 'senha-forte-123' })
      .expect(201);
    expect((login.body as { timeZone: string }).timeZone).toBe(
      'America/Manaus',
    );
  });
});
