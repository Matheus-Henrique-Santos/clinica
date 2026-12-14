import { DataSource } from 'typeorm';
import { User } from '../src/modules/auth/entities/user.entity';
import { seedDemoData } from '../src/database/seeds/demo.seed';
import {
  DEV_PASSWORD,
  DEV_USERNAME,
  seedDevUser,
} from '../src/database/seeds/dev-user.seed';
import { createTestApp, TestApp } from './support/test-app';

describe('Development user and login by username (e2e)', () => {
  let t: TestApp;
  let dataSource: DataSource;
  let clinicId: string;

  beforeAll(async () => {
    t = await createTestApp();
    dataSource = t.app.get(DataSource);
    clinicId = (await seedDemoData(dataSource)).clinicId;
  });

  afterAll(async () => {
    await t?.close();
  });

  it('creates Matheus once as a co-owner of the demo clinic', async () => {
    const first = await seedDevUser(dataSource, clinicId);
    const second = await seedDevUser(dataSource, clinicId);

    expect(first.created).toBe(true);
    expect(second).toEqual({ created: false, userId: first.userId });
    const matches = await dataSource
      .getRepository(User)
      .createQueryBuilder('user')
      .where('lower(user.username) = :name', { name: 'matheus' })
      .getMany();
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ clinicId, role: 'clinic_owner' });
  });

  it.each([DEV_USERNAME, 'matheus', ` ${DEV_USERNAME.toUpperCase()} `])(
    'signs in with the username %j and reads the clinic',
    async (login) => {
      const response = await t
        .http()
        .post('/auth/login')
        .send({ login, password: DEV_PASSWORD })
        .expect(201);
      const { access_token: token, user } = response.body as {
        access_token: string;
        user: { clinicId: string; username: string; password?: string };
      };
      expect(user.clinicId).toBe(clinicId);
      expect(user.password).toBeUndefined();

      await t
        .http()
        .get(`/clinics/${clinicId}/patients`)
        .set({ Authorization: `Bearer ${token}` })
        .expect(200);
    },
  );

  it('still signs in with an e-mail, in `login` or in the old `email` field', async () => {
    for (const body of [
      {
        login: 'dona@controlador-agendas.local',
        password: 'controlador-agendas-demo',
      },
      {
        email: 'dona@controlador-agendas.local',
        password: 'controlador-agendas-demo',
      },
    ]) {
      await t.http().post('/auth/login').send(body).expect(201);
    }
  });

  it('answers the same 401 for a wrong password and an unknown username', async () => {
    for (const body of [
      { login: DEV_USERNAME, password: 'errada' },
      { login: 'ninguem', password: DEV_PASSWORD },
    ]) {
      const response = await t
        .http()
        .post('/auth/login')
        .send(body)
        .expect(401);
      expect((response.body as { message: string }).message).toBe(
        'Usuário/e-mail ou senha inválidos',
      );
    }
  });

  it('rejects a login without user or password with 400', async () => {
    await t.http().post('/auth/login').send({ password: '123' }).expect(400);
    await t
      .http()
      .post('/auth/login')
      .send({ login: '  ', password: '123' })
      .expect(400);
    await t
      .http()
      .post('/auth/login')
      .send({ login: DEV_USERNAME })
      .expect(400);
  });

  it('keeps the username unique without regard to case', async () => {
    await expect(
      dataSource.query(
        `INSERT INTO users (email, password, "firstName", "lastName", username) VALUES ('x@controlador-agendas.local', 'x', 'X', 'Y', 'MATHEUS')`,
      ),
    ).rejects.toThrow(/IDX_users_username_lower/);
  });
});
