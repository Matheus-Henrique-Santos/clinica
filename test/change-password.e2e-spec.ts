import { DataSource } from 'typeorm';
import { DEMO_PASSWORD, seedDemoData } from '../src/database/seeds/demo.seed';
import { User } from '../src/modules/auth/entities/user.entity';
import { createTestApp, signUp, TestApp } from './support/test-app';

type Auth = { Authorization: string };

/** Everyone may change their own password, and whoever got theirs from the owner has to. */
describe('Change of password (e2e)', () => {
  let t: TestApp;
  let clinic: string;
  let owner: Auth & { email: string };

  const bearer = (token: string): Auth => ({
    Authorization: `Bearer ${token}`,
  });

  const login = async (email: string, password: string, status = 201) => {
    const response = await t
      .http()
      .post('/auth/login')
      .send({ login: email, password })
      .expect(status);
    return response.body as {
      access_token: string;
      user: { mustChangePassword: boolean };
    };
  };

  const change = (auth: Auth, currentPassword: string, newPassword: string) =>
    t
      .http()
      .post('/auth/password')
      .set(auth)
      .send({ currentPassword, newPassword });

  const patients = (auth: Auth) =>
    t.http().get(`/clinics/${clinic}/patients`).set(auth);

  const hire = async (path: string, email: string) => {
    const created = await t
      .http()
      .post(`/clinics/${clinic}/${path}`)
      .set('Authorization', owner.Authorization)
      .send({
        firstName: 'Ana',
        lastName: 'Equipe',
        email,
        ...(path === 'professionals' && { specialty: 'Pilates' }),
      })
      .expect(201);
    return created.body as { id: string; tempPassword: string };
  };

  beforeAll(async () => {
    t = await createTestApp();
    const session = await signUp(t, 'Dona');
    owner = { ...bearer(session.token), email: session.email };
    clinic = (
      (
        await t
          .http()
          .post('/clinics')
          .set('Authorization', owner.Authorization)
          .send({ name: 'Clínica Senhas' })
          .expect(201)
      ).body as { id: string }
    ).id;
  });

  afterAll(async () => {
    await t?.close();
  });

  it.each([
    ['professionals', 'fisio.senha@example.test'],
    ['receptionists', 'balcao.senha@example.test'],
  ])(
    'a password handed out to %s opens nothing until it is changed',
    async (path, email) => {
      const { id, tempPassword } = await hire(path, email);
      const first = await login(email, tempPassword);
      expect(first.user.mustChangePassword).toBe(true);
      const handed = bearer(first.access_token);

      const refused = await patients(handed).expect(403);
      expect(refused.body).toEqual({
        statusCode: 403,
        error: 'Forbidden',
        code: 'password_change_required',
        message: 'Sua senha é provisória. Crie a sua para continuar.',
      });
      await t.http().get('/auth/profile').set(handed).expect(200);

      // The password being replaced is the temporary one, and the refusals say so.
      const wrong = await change(handed, 'chute-errado', 'só-eu-sei-123');
      expect(wrong.status).toBe(422);
      expect(wrong.body).toMatchObject({
        code: 'wrong_temporary_password',
        message: 'A senha provisória não confere',
      });
      const same = await change(handed, tempPassword, tempPassword);
      expect(same.status).toBe(422);
      expect(same.body).toMatchObject({
        code: 'same_password',
        message: 'A nova senha deve ser diferente da provisória',
      });

      const changed = await change(handed, tempPassword, 'só-eu-sei-123');
      expect(changed.status).toBe(200);
      const body = changed.body as {
        access_token: string;
        user: Record<string, unknown>;
      };
      expect(body.user).toMatchObject({ email, mustChangePassword: false });
      expect(body.user).not.toHaveProperty('password');
      await patients(bearer(body.access_token)).expect(200);

      // What the owner knows no longer opens anything, nor the session it had opened.
      await login(email, tempPassword, 401);
      await patients(handed).expect(401);

      // A password renewed by the owner is handed out too.
      const renewed = await t
        .http()
        .post(`/clinics/${clinic}/${path}/${id}/password`)
        .set('Authorization', owner.Authorization);
      const again = await login(
        email,
        (renewed.body as { tempPassword: string }).tempPassword,
      );
      expect(again.user.mustChangePassword).toBe(true);
    },
  );

  it('the owner changes theirs whenever they want, ending the other sessions', async () => {
    const desk = bearer(
      (await login(owner.email, 'senha-forte-123')).access_token,
    );
    await patients(desk).expect(200);

    const wrong = await change(owner, 'chute-errado', 'nova-senha-123');
    // Not 401, which would mean the session is over.
    expect(wrong.status).toBe(422);
    expect(wrong.body).toMatchObject({
      code: 'wrong_current_password',
      message: 'A senha atual não confere',
    });
    const same = await change(owner, 'senha-forte-123', 'senha-forte-123');
    expect(same.status).toBe(422);
    expect(same.body).toMatchObject({
      message: 'A nova senha deve ser diferente da atual',
    });
    const short = await change(owner, 'senha-forte-123', 'curta').expect(400);
    expect(short.body).toMatchObject({
      message: ['A senha deve ter no mínimo 8 caracteres'],
    });
    await change(owner, 'senha-forte-123', 'x'.repeat(73)).expect(400);
    // 37 letters, 74 bytes: bcrypt would ignore the last one.
    await change(owner, 'senha-forte-123', 'ã'.repeat(37)).expect(400);
    await patients(desk).expect(200);

    const changed = await change(owner, 'senha-forte-123', 'nova-senha-123');
    expect(changed.status).toBe(200);
    await patients(desk).expect(401);
    owner = {
      ...bearer((changed.body as { access_token: string }).access_token),
      email: owner.email,
    };
    await patients(owner).expect(200);
    await login(owner.email, 'senha-forte-123', 401);
  });

  it('only one of two changes at the same time goes through', async () => {
    const session = await signUp(t, 'Dupla');
    const results = await Promise.all(
      ['primeira-senha', 'segunda-senha'].map((password) =>
        change(bearer(session.token), 'senha-forte-123', password),
      ),
    );
    // The late one is either a conflict, a password that no longer matches or an ended session.
    const statuses = results.map((r) => r.status).sort();
    expect(statuses[0]).toBe(200);
    expect([401, 409, 422]).toContain(statuses[1]);
  });

  it('limits the guesses of the current password', async () => {
    const session = await signUp(t, 'Chutes');
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const { status } = await change(
        bearer(session.token),
        `chute-${i}`,
        'nova-senha-123',
      );
      statuses.push(status);
    }
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(422));
    expect(statuses[10]).toBe(429);
  });

  it('needs a session', async () => {
    await t
      .http()
      .post('/auth/password')
      .send({ currentPassword: 'a', newPassword: 'nova-senha-123' })
      .expect(401);
  });

  it('does not ask the demo accounts, whose password is published, to change it', async () => {
    const dataSource = t.app.get(DataSource);
    const demo = await seedDemoData(dataSource);
    const reception = 'recepcao@controlador-agendas.local';
    // As the migration leaves a database that already had them.
    await dataSource
      .getRepository(User)
      .update({ clinicId: demo.clinicId }, { mustChangePassword: true });
    expect(
      (await login(reception, DEMO_PASSWORD)).user.mustChangePassword,
    ).toBe(true);
    expect((await seedDemoData(dataSource)).created).toBe(false);
    expect(
      (await login(reception, DEMO_PASSWORD)).user.mustChangePassword,
    ).toBe(false);
  });
});
