import { createTestApp, signUp, TestApp } from './support/test-app';

type Created = { id: string };

/**
 * Two clinics side by side: every route must keep clinic A's users away from
 * clinic B's records — by URL, by id and by references sent in the body.
 */
describe('Clinic isolation (e2e)', () => {
  let t: TestApp;
  let ownerA: { token: string; email: string };
  let ownerB: { token: string; email: string };
  const a = {} as Record<
    'clinic' | 'professional' | 'professionalToken' | 'patient',
    string
  >;
  const b = {} as Record<
    'clinic' | 'professional' | 'patient' | 'appointment',
    string
  >;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function post<T = Created>(
    token: string,
    url: string,
    body: object,
  ): Promise<T> {
    const response = await t
      .http()
      .post(url)
      .set(auth(token))
      .send(body)
      .expect(201);
    return response.body as T;
  }

  async function setUpClinic(token: string, name: string) {
    const clinic = await post(token, '/clinics', { name });
    const professional = await post<Created & { tempPassword: string }>(
      token,
      `/clinics/${clinic.id}/professionals`,
      {
        firstName: 'Prof',
        lastName: name,
        specialty: 'Fisioterapia',
        email: `prof.${clinic.id}@example.test`,
      },
    );
    const patient = await post(token, `/clinics/${clinic.id}/patients`, {
      firstName: 'Paciente',
      lastName: name,
    });
    const login = await t
      .http()
      .post('/auth/login')
      .send({
        email: `prof.${clinic.id}@example.test`,
        password: professional.tempPassword,
      })
      .expect(201);
    return {
      clinic: clinic.id,
      professional: professional.id,
      professionalToken: (login.body as { access_token: string }).access_token,
      patient: patient.id,
    };
  }

  beforeAll(async () => {
    t = await createTestApp();
    ownerA = await signUp(t, 'Ana');
    ownerB = await signUp(t, 'Bruno');
    Object.assign(a, await setUpClinic(ownerA.token, 'Clínica A'));
    Object.assign(b, await setUpClinic(ownerB.token, 'Clínica B'));

    const appointment = await post(
      ownerB.token,
      `/clinics/${b.clinic}/appointments`,
      {
        professionalId: b.professional,
        patientId: b.patient,
        startTime: '2027-01-11T13:00:00.000Z',
        endTime: '2027-01-11T14:00:00.000Z',
      },
    );
    b.appointment = appointment.id;
  });

  afterAll(async () => {
    await t?.close();
  });

  it('requires a login for every professional', async () => {
    await t
      .http()
      .post(`/clinics/${a.clinic}/professionals`)
      .set(auth(ownerA.token))
      .send({ firstName: 'Sem', lastName: 'Login', specialty: 'Pilates' })
      .expect(400);
  });

  it('requires authentication', async () => {
    await t.http().get(`/clinics/${a.clinic}/patients`).expect(401);
  });

  it.each([
    'patients',
    'professionals',
    'appointments',
    'evolutions/00000000-0000-4000-8000-000000000000',
  ])("forbids listing another clinic's %s", async (resource) => {
    await t
      .http()
      .get(`/clinics/${b.clinic}/${resource}`)
      .set(auth(ownerA.token))
      .expect(403);
  });

  it("answers 404 for another clinic's record under one's own clinic", async () => {
    await t
      .http()
      .get(`/clinics/${a.clinic}/patients/${b.patient}`)
      .set(auth(ownerA.token))
      .expect(404);
    await t
      .http()
      .put(`/clinics/${a.clinic}/appointments/${b.appointment}`)
      .set(auth(ownerA.token))
      .send({ notes: 'tentativa' })
      .expect(404);
  });

  it('never takes the clinic from the request body', async () => {
    await t
      .http()
      .post(`/clinics/${a.clinic}/patients`)
      .set(auth(ownerA.token))
      .send({ firstName: 'Intrusa', clinicId: b.clinic })
      .expect(400);
  });

  it.each([
    ['professional', () => ({ professionalId: b.professional })],
    ['patient', () => ({ patientId: b.patient })],
  ])(
    "refuses an appointment with another clinic's %s",
    async (_, reference) => {
      await t
        .http()
        .post(`/clinics/${a.clinic}/appointments`)
        .set(auth(ownerA.token))
        .send({
          professionalId: a.professional,
          patientId: a.patient,
          startTime: '2027-01-12T13:00:00.000Z',
          endTime: '2027-01-12T14:00:00.000Z',
          ...reference(),
        })
        .expect(422);
    },
  );

  it('books an appointment when every reference is local', async () => {
    const appointment = await post<{ clinicId: string }>(
      ownerA.token,
      `/clinics/${a.clinic}/appointments`,
      {
        professionalId: a.professional,
        patientId: a.patient,
        startTime: '2027-01-12T13:00:00.000Z',
        endTime: '2027-01-12T14:00:00.000Z',
      },
    );
    expect(appointment.clinicId).toBe(a.clinic);
  });

  it("refuses an evolution for another clinic's appointment", async () => {
    await t
      .http()
      .post(`/clinics/${a.clinic}/evolutions`)
      .set(auth(a.professionalToken))
      .send({ appointmentId: b.appointment, subjective: 'x' })
      .expect(422);
  });

  it("cannot pull another clinic's owner in by e-mail", async () => {
    await t
      .http()
      .post(`/clinics/${a.clinic}/professionals`)
      .set(auth(ownerA.token))
      .send({
        firstName: 'Bruno',
        lastName: 'B',
        specialty: 'Pilates',
        email: ownerB.email.toUpperCase(),
      })
      .expect(409);
    // As a patient he is welcome: that has nothing to do with his login.
    await t
      .http()
      .post(`/clinics/${a.clinic}/patients`)
      .set(auth(ownerA.token))
      .send({ firstName: 'Bruno', email: ownerB.email })
      .expect(201);

    // Bruno is still the owner of clinic B.
    await t
      .http()
      .get(`/clinics/${b.clinic}/patients`)
      .set(auth(ownerB.token))
      .expect(200);
  });

  it('does not let a clinic member open a second clinic', async () => {
    await t
      .http()
      .post('/clinics')
      .set(auth(ownerA.token))
      .send({ name: 'Clínica paralela' })
      .expect(409);
  });

  it('lists only the clinics one owns', async () => {
    const response = await t
      .http()
      .get('/clinics')
      .set(auth(ownerA.token))
      .expect(200);

    expect((response.body as Created[]).map((clinic) => clinic.id)).toEqual([
      a.clinic,
    ]);
  });

  it('never accepts a role on public sign-up', async () => {
    await t
      .http()
      .post('/auth/register')
      .send({
        email: 'mallory@example.test',
        password: 'senha-forte-123',
        firstName: 'Mallory',
        lastName: 'Teste',
        role: 'admin',
      })
      .expect(400);
  });
});
