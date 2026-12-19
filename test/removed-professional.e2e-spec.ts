import { DataSource } from 'typeorm';
import { UnlinkRemovedProfessionals1797694200000 } from '../src/database/migrations/1797694200000-UnlinkRemovedProfessionals';
import { createTestApp, signUp, TestApp } from './support/test-app';

describe('Removing a professional (e2e)', () => {
  let t: TestApp;
  let clinic: string;
  let owner: { Authorization: string };
  let ownerId: string;

  beforeAll(async () => {
    t = await createTestApp();
    const session = await signUp(t, 'Olga');
    owner = { Authorization: `Bearer ${session.token}` };
    ownerId = session.userId;
    const created = await t
      .http()
      .post('/clinics')
      .set(owner)
      .send({ name: 'Clínica Equipe' })
      .expect(201);
    clinic = (created.body as { id: string }).id;
  });

  afterAll(async () => {
    await t?.close();
  });

  const hire = async (body: Record<string, string>) => {
    const response = await t
      .http()
      .post(`/clinics/${clinic}/professionals`)
      .set(owner)
      .send({ lastName: 'Souza', specialty: 'Fisioterapia', ...body })
      .expect(201);
    return response.body as { id: string; tempPassword?: string };
  };

  const signIn = async (login: string, password = '') => {
    const response = await t
      .http()
      .post('/auth/login')
      .send({ login, password })
      .expect(201);
    return {
      Authorization: `Bearer ${(response.body as { access_token: string }).access_token}`,
    };
  };

  const openPatients = (session: { Authorization: string }) =>
    t.http().get(`/clinics/${clinic}/patients`).set(session);

  const remove = (id: string) =>
    t
      .http()
      .delete(`/clinics/${clinic}/professionals/${id}`)
      .set(owner)
      .expect(200);

  it('cuts the access at once, and gives back the same profile to who returns', async () => {
    const email = 'rafael.removido@example.test';
    const { id, tempPassword } = await hire({ firstName: 'Rafael', email });
    const session = await signIn(email, tempPassword);
    await openPatients(session).expect(200);

    await remove(id);
    await openPatients(session).expect(403);
    await openPatients(await signIn(email, tempPassword)).expect(403);

    const again = await hire({ firstName: 'Rafael', email });
    expect(again.id).toBe(id);
    // Coming back takes a new password: the old one and its sessions are gone.
    expect(again.tempPassword).not.toBe(tempPassword);
    await openPatients(session).expect(401);
    await openPatients(await signIn(email, again.tempPassword)).expect(200);
  });

  it('does not get the access back by being registered as a patient', async () => {
    const email = 'pablo.paciente@example.test';
    const { id, tempPassword } = await hire({ firstName: 'Pablo', email });
    const session = await signIn(email, tempPassword);
    await remove(id);
    await t
      .http()
      .post(`/clinics/${clinic}/patients`)
      .set(owner)
      .send({ firstName: 'Pablo', email })
      .expect(201);
    await openPatients(session).expect(403);
  });

  it('gets a new password from the owner, who cannot lose their own that way', async () => {
    const email = 'sonia.senha@example.test';
    const { id, tempPassword } = await hire({ firstName: 'Sônia', email });
    const session = await signIn(email, tempPassword);
    const renew = (who: string, auth = owner) =>
      t
        .http()
        .post(`/clinics/${clinic}/professionals/${who}/password`)
        .set(auth);
    await renew(id, session).expect(403);
    const { tempPassword: renewed } = (await renew(id).expect(200)).body as {
      tempPassword: string;
    };
    await t
      .http()
      .post('/auth/login')
      .send({ login: email, password: tempPassword })
      .expect(401);
    await openPatients(await signIn(email, renewed)).expect(200);

    const self = await hire({ firstName: 'Olga', userId: ownerId });
    expect(self.tempPassword).toBeUndefined();
    await renew(self.id).expect(409);
    await remove(self.id);
    await remove(id);
    await renew(id).expect(409);
  });

  it('keeps the owner in the clinic when only the professional profile is removed', async () => {
    const { id } = await hire({ firstName: 'Olga', userId: ownerId });
    await remove(id);
    await openPatients(owner).expect(200);
  });

  it('keeps what they had booked editable, without taking new bookings', async () => {
    const { id } = await hire({
      firstName: 'Nina',
      email: 'nina@example.test',
    });
    const start = '2027-03-01T13:00:00.000Z';
    const times = { startTime: start, endTime: '2027-03-01T13:50:00.000Z' };
    const booked = await t
      .http()
      .post(`/clinics/${clinic}/appointments`)
      .set(owner)
      .send({ professionalId: id, ...times })
      .expect(201);
    await remove(id);

    const edit = (body: object, status: number) =>
      t
        .http()
        .put(
          `/clinics/${clinic}/appointments/${(booked.body as { id: string }).id}`,
        )
        .set(owner)
        .send({ professionalId: id, ...times, ...body })
        .expect(status);
    const edited = await edit({ notes: 'Avisar a paciente' }, 200);
    expect(edited.body).toMatchObject({ notes: 'Avisar a paciente' });
    await edit({ endTime: '2027-03-01T14:00:00.000Z' }, 422);
  });

  it('unlinks who had been removed before the fix', async () => {
    const dataSource = t.app.get(DataSource);
    const email = 'lia.antiga@example.test';
    const { id, tempPassword } = await hire({ firstName: 'Lia', email });
    const session = await signIn(email, tempPassword);
    const active = await hire({
      firstName: 'Ativa',
      email: 'ativa@example.test',
    });
    const activeSession = await signIn(
      'ativa@example.test',
      active.tempPassword,
    );
    await dataSource.query(
      `UPDATE professionals SET "isActive" = false WHERE id = $1`,
      [id],
    );
    await openPatients(session).expect(200);

    const queryRunner = dataSource.createQueryRunner();
    await new UnlinkRemovedProfessionals1797694200000().up(queryRunner);
    await queryRunner.release();

    await openPatients(session).expect(403);
    await openPatients(activeSession).expect(200);
    await openPatients(owner).expect(200);
  });
});
