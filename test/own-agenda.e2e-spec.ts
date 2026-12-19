import { createTestApp, signUp, TestApp } from './support/test-app';

type Auth = { Authorization: string };

describe('A professional writes only to their own agenda (e2e)', () => {
  let t: TestApp;
  let base: string;
  let owner: Auth;
  let ana: { id: string; auth: Auth };
  let beto: { id: string; auth: Auth };
  let patient: string;

  const send = async (
    method: 'post' | 'put' | 'delete',
    path: string,
    auth: Auth,
    body: object,
    status: number,
  ) =>
    (
      await t
        .http()
        [method](`${base}${path}`)
        .set(auth)
        .send(body)
        .expect(status)
    ).body as { id: string; tempPassword: string; message: string };

  const hire = async (firstName: string) => {
    const email = `${firstName.toLowerCase()}.agenda@example.test`;
    const { id, tempPassword } = await send(
      'post',
      '/professionals',
      owner,
      {
        firstName,
        lastName: 'Fisio',
        specialty: 'Pilates',
        email,
        workDays: ['monday'],
        workStartTime: '08:00',
        workEndTime: '18:00',
      },
      201,
    );
    const login = await t
      .http()
      .post('/auth/login')
      .send({ login: email, password: tempPassword })
      .expect(201);
    const { access_token } = login.body as { access_token: string };
    return { id, auth: { Authorization: `Bearer ${access_token}` } };
  };

  const slot = (professionalId: string, hour: string) => ({
    professionalId,
    patientId: patient,
    startTime: `2027-03-01T${hour}:00:00-03:00`,
    endTime: `2027-03-01T${hour}:50:00-03:00`,
  });

  beforeAll(async () => {
    t = await createTestApp();
    owner = { Authorization: `Bearer ${(await signUp(t, 'Dona')).token}` };
    const created = await t
      .http()
      .post('/clinics')
      .set(owner)
      .send({ name: 'Clínica Agenda' })
      .expect(201);
    base = `/clinics/${(created.body as { id: string }).id}`;
    ana = await hire('Ana');
    beto = await hire('Beto');
    patient = (
      await send('post', '/patients', owner, { firstName: 'Carla' }, 201)
    ).id;
  });

  afterAll(async () => {
    await t?.close();
  });

  it('books, changes and cancels their own', async () => {
    const { id } = await send(
      'post',
      '/appointments',
      ana.auth,
      slot(ana.id, '09'),
      201,
    );
    const path = `/appointments/${id}`;
    await send('put', path, ana.auth, { notes: 'Trazer exames' }, 200);
    await send('put', `${path}/status`, ana.auth, { status: 'confirmed' }, 200);
    await send('put', `${path}/status`, ana.auth, { status: 'cancelled' }, 200);
  });

  it("never touches a colleague's, which stays visible", async () => {
    const { message } = await send(
      'post',
      '/appointments',
      beto.auth,
      slot(ana.id, '10'),
      403,
    );
    expect(message).toMatch(/próprios atendimentos/);
    const { id: other } = await send(
      'post',
      '/appointments',
      owner,
      slot(ana.id, '10'),
      201,
    );
    const path = `/appointments/${other}`;
    await t.http().get(`${base}${path}`).set(beto.auth).expect(200);
    await send('put', path, beto.auth, { value: 1 }, 403);
    await send(
      'put',
      `${path}/status`,
      beto.auth,
      { status: 'cancelled' },
      403,
    );
    await send('delete', path, beto.auth, {}, 403);
    // Other spellings the database also reads as the same id.
    for (const id of [other.replaceAll('-', ''), `{${other}}`]) {
      const alias = `/appointments/${encodeURIComponent(id)}`;
      await send('put', alias, beto.auth, { value: 1 }, 400);
      await send('delete', alias, beto.auth, {}, 400);
      await send('put', alias, owner, { value: 1 }, 400);
    }
    // Nor hands one of their own over to somebody else.
    await send('put', path, ana.auth, { professionalId: beto.id }, 403);
    const missing = '/appointments/00000000-0000-4000-8000-000000000000';
    await send('put', missing, beto.auth, { notes: 'x' }, 404);
  });

  it('follows the same rule for packages', async () => {
    const rule = (professionalId: string) => ({
      professionalId,
      patientId: patient,
      durationMinutes: 50,
      startDate: '2027-04-05',
      startTime: '09:00',
      weekdays: [1],
      sessions: 2,
      expectedStarts: ['2027-04-05T12:00:00.000Z', '2027-04-12T12:00:00.000Z'],
    });
    await send('post', '/appointment-series', beto.auth, rule(ana.id), 403);
    const created = (await send(
      'post',
      '/appointment-series',
      owner,
      rule(ana.id),
      201,
    )) as unknown as {
      series: { id: string };
      appointments: Array<{ id: string }>;
    };
    const path = `/appointment-series/${created.series.id}/cancel`;
    const body = { fromAppointmentId: created.appointments[0].id };
    await send('post', path, beto.auth, body, 403);
    // The second session goes to Beto: Ana no longer cancels it, not even in bulk.
    const second = `/appointments/${created.appointments[1].id}`;
    await send('put', second, owner, { professionalId: beto.id }, 200);
    await send('post', path, ana.auth, body, 422);
    await send('put', second, owner, { professionalId: ana.id }, 200);
    await send('post', path, ana.auth, body, 200);
  });

  it('leaves removing patients to the owner and the reception', async () => {
    const { id } = await send(
      'post',
      '/patients',
      owner,
      { firstName: 'Duplicada' },
      201,
    );
    await send('delete', `/patients/${id}`, ana.auth, {}, 403);
    await send('delete', `/patients/${id}`, owner, {}, 200);
  });
});
