import { DataSource } from 'typeorm';
import { User, UserRole } from '../src/modules/auth/entities/user.entity';
import { createTestApp, signUp, TestApp } from './support/test-app';

type Auth = { Authorization: string };
interface Created {
  id: string;
  tempPassword?: string;
}

describe('Reception logins (e2e)', () => {
  let t: TestApp;
  let clinic: string;
  let owner: Auth;
  let patient: string;
  let base: string;

  const openClinic = async (name: string) => {
    const session = await signUp(t, name);
    const auth = { Authorization: `Bearer ${session.token}` };
    const created = await t
      .http()
      .post('/clinics')
      .set(auth)
      .send({ name: `Clínica ${name}` })
      .expect(201);
    return { auth, id: (created.body as { id: string }).id };
  };

  const hire = async (email: string, status = 201, auth = owner) =>
    (
      await t
        .http()
        .post(base)
        .set(auth)
        .send({ firstName: ' Rita ', lastName: 'Balcão', email })
        .expect(status)
    ).body as Created & { message: string };

  const signIn = async (login: string, password = ''): Promise<Auth> => {
    const response = await t
      .http()
      .post('/auth/login')
      .send({ login, password })
      .expect(201);
    return {
      Authorization: `Bearer ${(response.body as { access_token: string }).access_token}`,
    };
  };

  const hireProfessional = async (email: string) =>
    (
      await t
        .http()
        .post(`/clinics/${clinic}/professionals`)
        .set(owner)
        .send({
          firstName: 'Ana',
          lastName: 'Fisio',
          specialty: 'Fisioterapia',
          email,
        })
        .expect(201)
    ).body as Created;

  const get = (path: string, auth: Auth) =>
    t.http().get(`/clinics/${clinic}${path}`).set(auth);

  beforeAll(async () => {
    t = await createTestApp();
    ({ auth: owner, id: clinic } = await openClinic('Dona'));
    base = `/clinics/${clinic}/receptionists`;
    patient = (
      (
        await t
          .http()
          .post(`/clinics/${clinic}/patients`)
          .set(owner)
          .send({ firstName: 'Carla', lastName: 'Paciente' })
          .expect(201)
      ).body as Created
    ).id;
  });

  afterAll(async () => {
    await t?.close();
  });

  it('gives a login that runs the desk and stays out of the records', async () => {
    const created = await hire('rita@example.test');
    expect(created).toEqual({
      id: expect.any(String) as string,
      firstName: 'Rita',
      lastName: 'Balcão',
      email: 'rita@example.test',
      tempPassword: expect.stringMatching(/^[0-9a-f]{12}$/) as string,
    });

    const rita = await signIn('rita@example.test', created.tempPassword);
    await get('/patients', rita).expect(200);
    await get(`/patients/${patient}/record`, rita).expect(403);
    await get('/receptionists', rita).expect(403);
    await hire('colega@example.test', 403, rita);

    const list = await get('/receptionists', owner).expect(200);
    expect(list.body).toEqual([
      {
        id: created.id,
        firstName: 'Rita',
        lastName: 'Balcão',
        email: 'rita@example.test',
      },
    ]);
    expect((await hire('rita@example.test', 409)).message).toBe(
      'Esta pessoa já faz parte da equipe',
    );
  });

  it('renews a lost password', async () => {
    const email = 'senha@example.test';
    const { id, tempPassword } = await hire(email);
    const renewed = await t
      .http()
      .post(`${base}/${id}/password`)
      .set(owner)
      .expect(200);
    await signIn(
      email,
      (renewed.body as { tempPassword: string }).tempPassword,
    );
    await t
      .http()
      .post('/auth/login')
      .send({ login: email, password: tempPassword })
      .expect(401);
  });

  it('cuts the access at once, and takes the person back later', async () => {
    const email = 'volta@example.test';
    const { id, tempPassword } = await hire(email);
    const session = await signIn(email, tempPassword);
    await get('/patients', session).expect(200);

    await t.http().delete(`${base}/${id}`).set(owner).expect(204);
    await get('/patients', session).expect(403);
    await t.http().delete(`${base}/${id}`).set(owner).expect(404);

    const again = await hire(email);
    expect(again.id).toBe(id);
    expect(again.tempPassword).not.toBe(tempPassword);
    await get('/patients', session).expect(401);
    await get('/patients', await signIn(email, again.tempPassword)).expect(200);
  });

  it('becomes a professional with the same login and all the access of one', async () => {
    const email = 'promovida@example.test';
    const { id, tempPassword } = await hire(email);
    const session = await signIn(email, tempPassword);
    await get(`/patients/${patient}/record`, session).expect(403);

    const promoted = await hireProfessional(email);
    expect(promoted.tempPassword).toBeUndefined();
    await get(`/patients/${patient}/record`, session).expect(200);
    await t.http().delete(`${base}/${id}`).set(owner).expect(404);

    await t
      .http()
      .delete(`/clinics/${clinic}/professionals/${promoted.id}`)
      .set(owner)
      .expect(200);
    await get('/patients', session).expect(403);
  });

  it('a password one clinic handed out is worth nothing in the next', async () => {
    const victim = await signUp(t, 'Vitor');
    const { id, tempPassword } = await hire(victim.email);
    // Whoever signed up with this e-mail before is out from now on.
    await get('/patients', {
      Authorization: `Bearer ${victim.token}`,
    }).expect(401);
    await t.http().delete(`${base}/${id}`).set(owner).expect(204);

    const next = await openClinic('Proxima');
    const hired = await t
      .http()
      .post(`/clinics/${next.id}/professionals`)
      .set(next.auth)
      .send({
        firstName: 'Vitor',
        lastName: 'Fisio',
        specialty: 'Pilates',
        email: victim.email,
      })
      .expect(201);
    await t
      .http()
      .post('/auth/login')
      .send({ login: victim.email, password: tempPassword })
      .expect(401);
    const own = await signIn(
      victim.email,
      (hired.body as Created).tempPassword,
    );
    await t.http().get(`/clinics/${next.id}/patients`).set(own).expect(200);
  });

  it('treats the e-mail the same in any case, also at the same time', async () => {
    const results = await Promise.all(
      ['Caixa@Example.test', 'caixa@example.test', 'CAIXA@example.TEST'].map(
        (email) =>
          t
            .http()
            .post(base)
            .set(owner)
            .send({ firstName: 'Caio', lastName: 'Balcão', email }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    const { tempPassword } = results.find((r) => r.status === 201)!
      .body as Created;
    await get(
      '/patients',
      await signIn('CaIxA@example.test', tempPassword),
    ).expect(200);
  });

  it('never demotes the owner or a professional', async () => {
    const email = 'ana.equipe@example.test';
    const { id, tempPassword } = await hireProfessional(email);
    await hire(email, 409);
    const ana = await signIn(email, tempPassword);
    await get(`/patients/${patient}/record`, ana).expect(200);

    const { userId } = (await get(`/professionals/${id}`, owner).expect(200))
      .body as { userId: string };
    await t.http().delete(`${base}/${userId}`).set(owner).expect(404);
    await t.http().post(`${base}/${userId}/password`).set(owner).expect(404);
  });

  it('keeps clinics apart', async () => {
    const { id } = await hire('nossa@example.test');
    const other = await openClinic('Outra');
    const path = `/clinics/${other.id}/receptionists`;
    await t.http().get(base).set(other.auth).expect(403);
    await t.http().delete(`${path}/${id}`).set(other.auth).expect(404);
    await t.http().post(`${path}/${id}/password`).set(other.auth).expect(404);
    await t
      .http()
      .post(path)
      .set(other.auth)
      .send({
        firstName: 'Rita',
        lastName: 'Balcão',
        email: 'nossa@example.test',
      })
      .expect(409);
  });

  it('answers 409 to who signs up twice at the same time', async () => {
    const body = {
      email: 'dupla@example.test',
      password: 'senha-forte-123',
      firstName: 'Dupla',
      lastName: 'Teste',
    };
    const results = await Promise.all(
      [1, 2, 3].map(() => t.http().post('/auth/register').send(body)),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it('treats every owner of the clinic alike, except for closing it', async () => {
    const partner = await signUp(t, 'Socia');
    const auth = { Authorization: `Bearer ${partner.token}` };
    const path = `/clinics/${clinic}`;
    await t.http().get(path).set(auth).expect(404);
    await t.app.get(DataSource).getRepository(User).update(partner.userId, {
      clinicId: clinic,
      role: UserRole.CLINIC_OWNER,
    });

    await t.http().get(path).set(auth).expect(200);
    await t.http().get(`${path}/stats`).set(auth).expect(200);
    const saved = await t
      .http()
      .put(path)
      .set(auth)
      .send({ phone: '1133334444' })
      .expect(200);
    expect(saved.body).toMatchObject({ phone: '1133334444' });
    await t.http().delete(path).set(auth).expect(404);
    await t.http().get(`/clinics/${clinic}`).set(owner).expect(200);

    const desk = await hire('mesa@example.test');
    const rita = await signIn('mesa@example.test', desk.tempPassword);
    await t.http().get(path).set(rita).expect(404);
    await t.http().put(path).set(rita).send({ name: 'Outra' }).expect(404);
  });

  it('refuses blank names and bad e-mails', async () => {
    for (const body of [
      { firstName: '  ', lastName: 'Balcão', email: 'a@example.test' },
      { firstName: 'Rita', lastName: 'Balcão', email: 'rita' },
      {
        firstName: 'Rita',
        lastName: 'Balcão',
        email: 'b@example.test',
        role: 'admin',
      },
    ]) {
      await t.http().post(base).set(owner).send(body).expect(400);
    }
  });
});
