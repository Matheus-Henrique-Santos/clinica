import { createTestApp, signUp, TestApp } from './support/test-app';

describe('Removing a patient (e2e)', () => {
  let t: TestApp;
  let base: string;
  let owner: { Authorization: string };
  let professional: string;

  const call = async <T = { id: string }>(
    method: 'get' | 'post' | 'put' | 'delete',
    path: string,
    status: number,
    body?: object,
  ) =>
    (
      await t
        .http()
        [method](`${base}${path}`)
        .set(owner)
        .send(body)
        .expect(status)
    ).body as T;

  const names = (list: Array<{ firstName: string }>) =>
    list.map((patient) => patient.firstName);

  const book = (patientId: string, start: Date) =>
    call('post', '/appointments', 201, {
      professionalId: professional,
      patientId,
      startTime: start.toISOString(),
      endTime: new Date(start.getTime() + 50 * 60_000).toISOString(),
    });

  beforeAll(async () => {
    t = await createTestApp();
    owner = { Authorization: `Bearer ${(await signUp(t, 'Dona')).token}` };
    const created = await t
      .http()
      .post('/clinics')
      .set(owner)
      .send({ name: 'Clínica Arquivo' })
      .expect(201);
    base = `/clinics/${(created.body as { id: string }).id}`;
    professional = (
      await call('post', '/professionals', 201, {
        firstName: 'Ana',
        lastName: 'Fisio',
        specialty: 'Pilates',
        email: 'ana.arquivo@example.test',
      })
    ).id;
  });

  afterAll(async () => {
    await t?.close();
  });

  it('waits for the appointments ahead to be cancelled', async () => {
    const { id } = await call('post', '/patients', 201, {
      firstName: 'Marcada',
    });
    // Monday, 1 March 2027, 10:00 in São Paulo: no holiday, no set hours.
    const { id: ahead } = await book(id, new Date('2027-03-01T13:00:00Z'));
    const refused = await call<{ message: string }>(
      'delete',
      `/patients/${id}`,
      409,
    );
    expect(refused.message).toBe(
      'Este paciente tem 1 consulta marcada. Cancele antes de excluir.',
    );
    expect(names(await call('get', '/patients', 200))).toContain('Marcada');

    await call('put', `/appointments/${ahead}/status`, 200, {
      status: 'cancelled',
    });
    await call('delete', `/patients/${id}`, 200);
  });

  it('never leaves an appointment ahead for a patient removed meanwhile', async () => {
    const day = new Date('2027-04-05T11:00:00Z').getTime();
    for (let round = 0; round < 8; round++) {
      const { id } = await call('post', '/patients', 201, {
        firstName: `Corrida ${round}`,
      });
      const start = new Date(day + round * 3_600_000);
      const [booked, removed] = await Promise.all([
        t
          .http()
          .post(`${base}/appointments`)
          .set(owner)
          .send({
            professionalId: professional,
            patientId: id,
            startTime: start.toISOString(),
            endTime: new Date(start.getTime() + 50 * 60_000).toISOString(),
          }),
        t.http().delete(`${base}/patients/${id}`).set(owner),
      ]);
      // Whoever comes first wins; the other is told.
      expect([
        [201, 409],
        [422, 200],
      ]).toContainEqual([booked.status, removed.status]);
    }
  });

  it('does not go back to the agenda by moving an old booking', async () => {
    const { id } = await call('post', '/patients', 201, {
      firstName: 'Antigo',
    });
    const old = await book(id, new Date('2026-03-02T13:00:00Z'));
    await call('delete', `/patients/${id}`, 200);
    await call('put', `/appointments/${old.id}`, 422, {
      startTime: '2027-03-03T13:00:00Z',
    });
  });

  it('keeps the record readable and brings the patient back with it', async () => {
    const email = 'carla@example.test';
    const { id } = await call('post', '/patients', 201, {
      firstName: 'Carla',
      email,
    });
    await call('delete', `/patients/${id}`, 200);

    expect(names(await call('get', '/patients', 200))).not.toContain('Carla');
    expect(names(await call('get', '/patients/search?q=carla', 200))).toEqual(
      [],
    );
    expect(names(await call('get', '/patients?removed=true', 200))).toContain(
      'Carla',
    );
    expect(
      names(await call('get', '/patients/search?q=carla&removed=true', 200)),
    ).toEqual(['Carla']);
    await call('get', '/patients?removed=talvez', 400);

    // The law keeps the record for years after the last visit.
    await call('get', `/patients/${id}/record`, 200);
    await call('get', `/patients/${id}/record/access-log`, 200);
    await call('post', '/appointments', 422, {
      professionalId: professional,
      patientId: id,
      startTime: '2027-03-02T13:00:00Z',
      endTime: '2027-03-02T13:50:00Z',
    });

    // Registering again by mistake is possible, and so is undoing it.
    const twin = await call('post', '/patients', 201, {
      firstName: 'Carla 2',
      email,
    });
    await call('delete', `/patients/${twin.id}`, 200);
    await call('post', `/patients/${id}/restore`, 200);
    expect(names(await call('get', '/patients', 200))).toContain('Carla');
  });
});
