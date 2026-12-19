import { createTestApp, signUp, TestApp } from './support/test-app';

interface CalendarDay {
  date: string;
  name: string;
  type: string;
  closed: boolean;
  source: 'national' | 'clinic';
}

/** Holiday calendar per clinic: computed national days plus local entries. */
describe('Holidays (e2e)', () => {
  let t: TestApp;
  let owner: string;
  let professional: string;
  let otherOwner: string;
  let clinic: string;
  let otherClinic: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  const calendar = async (from: string, to: string) =>
    (
      await t
        .http()
        .get(`/clinics/${clinic}/holidays`)
        .query({ from, to })
        .set(auth(owner))
        .expect(200)
    ).body as CalendarDay[];

  beforeAll(async () => {
    t = await createTestApp();
    owner = (await signUp(t, 'Olga')).token;
    otherOwner = (await signUp(t, 'Otto')).token;

    const createClinic = async (token: string, name: string) =>
      (
        await t
          .http()
          .post('/clinics')
          .set(auth(token))
          .send({ name })
          .expect(201)
      ).body as { id: string };
    clinic = (await createClinic(owner, 'Clínica Feriados')).id;
    otherClinic = (await createClinic(otherOwner, 'Outra Clínica')).id;

    const email = `fisio.${clinic}@example.test`;
    const created = await t
      .http()
      .post(`/clinics/${clinic}/professionals`)
      .set(auth(owner))
      .send({
        firstName: 'Fisio',
        lastName: 'Teste',
        specialty: 'Fisioterapia',
        email,
      })
      .expect(201);
    const login = await t
      .http()
      .post('/auth/login')
      .send({
        email,
        password: (created.body as { tempPassword: string }).tempPassword,
      })
      .expect(201);
    professional = (login.body as { access_token: string }).access_token;
  });

  afterAll(async () => {
    await t?.close();
  });

  it('keeps the agenda webhook closed while the local driver is in use', async () => {
    await t
      .http()
      .post('/integrations/agenda/webhook')
      .send({ type: 'booking.cancelled', data: { id: 'bk-1' } })
      .expect(404);
  });

  it('lists the computed national calendar for any member', async () => {
    const days = await t
      .http()
      .get(`/clinics/${clinic}/holidays`)
      .query({ from: '2027-01-01', to: '2027-12-31' })
      .set(auth(professional))
      .expect(200);

    expect((days.body as CalendarDay[]).map((d) => d.date)).toEqual([
      '2027-01-01',
      '2027-02-08',
      '2027-02-09',
      '2027-03-26',
      '2027-04-21',
      '2027-05-01',
      '2027-05-27',
      '2027-09-07',
      '2027-10-12',
      '2027-11-02',
      '2027-11-15',
      '2027-11-20',
      '2027-12-25',
    ]);
  });

  it('validates the range', async () => {
    for (const query of [
      { from: '2027-02-30', to: '2027-03-01' },
      { from: '2027-03-01', to: '2027-02-01' },
      { from: '2027-01-01' },
    ]) {
      await t
        .http()
        .get(`/clinics/${clinic}/holidays`)
        .query(query)
        .set(auth(owner))
        .expect(400);
    }
  });

  it('merges yearly local holidays and closures into the calendar', async () => {
    const add = (body: object) =>
      t
        .http()
        .post(`/clinics/${clinic}/holidays/custom`)
        .set(auth(owner))
        .send(body)
        .expect(201);
    await add({
      name: '  Aniversário da cidade ',
      type: 'municipal',
      startDate: '2027-01-25',
      recurringYearly: true,
    });
    await add({
      name: 'Recesso de fim de ano',
      type: 'closure',
      startDate: '2027-12-27',
      endDate: '2027-12-31',
    });

    const days = await calendar('2027-12-24', '2028-01-31');

    expect(
      days.filter((d) => d.source === 'clinic').map((d) => d.date),
    ).toEqual([
      '2027-12-27',
      '2027-12-28',
      '2027-12-29',
      '2027-12-30',
      '2027-12-31',
      '2028-01-25',
    ]);
  });

  it('lets the clinic stay open on optional days', async () => {
    const carnival = async () =>
      (await calendar('2027-02-08', '2027-02-09')).map((d) => d.closed);
    expect(await carnival()).toEqual([true, true]);

    await t
      .http()
      .put(`/clinics/${clinic}`)
      .set(auth(owner))
      .send({ observesOptionalHolidays: false })
      .expect(200);

    expect(await carnival()).toEqual([false, false]);
  });

  it('refuses names made only of spaces', async () => {
    const blank = { name: '   ' };
    await t
      .http()
      .post(`/clinics/${clinic}/holidays/custom`)
      .set(auth(owner))
      .send({ ...blank, type: 'closure', startDate: '2027-05-10' })
      .expect(400);
    await t
      .http()
      .put(`/clinics/${clinic}`)
      .set(auth(owner))
      .send(blank)
      .expect(400);
  });

  it('rejects a period that ends before it starts', async () => {
    await t
      .http()
      .post(`/clinics/${clinic}/holidays/custom`)
      .set(auth(owner))
      .send({
        name: 'Invertido',
        type: 'closure',
        startDate: '2027-05-10',
        endDate: '2027-05-01',
      })
      .expect(422);
  });

  it('only lets the owner or reception manage entries', async () => {
    await t
      .http()
      .post(`/clinics/${clinic}/holidays/custom`)
      .set(auth(professional))
      .send({ name: 'Folga', type: 'closure', startDate: '2027-06-01' })
      .expect(403);
  });

  it("keeps each clinic's entries to itself", async () => {
    const created = await t
      .http()
      .post(`/clinics/${otherClinic}/holidays/custom`)
      .set(auth(otherOwner))
      .send({ name: 'Reforma', type: 'closure', startDate: '2027-08-02' })
      .expect(201);
    const id = (created.body as { id: string }).id;

    await t
      .http()
      .get(`/clinics/${otherClinic}/holidays/custom`)
      .set(auth(owner))
      .expect(403);
    await t
      .http()
      .put(`/clinics/${clinic}/holidays/custom/${id}`)
      .set(auth(owner))
      .send({ name: 'Sequestro' })
      .expect(404);
    await t
      .http()
      .delete(`/clinics/${clinic}/holidays/custom/${id}`)
      .set(auth(owner))
      .expect(404);

    const own = await t
      .http()
      .get(`/clinics/${clinic}/holidays/custom`)
      .set(auth(owner))
      .expect(200);
    expect((own.body as { name: string }[]).map((h) => h.name)).toEqual([
      'Aniversário da cidade',
      'Recesso de fim de ano',
    ]);
  });

  it('updates and deletes an entry', async () => {
    const created = await t
      .http()
      .post(`/clinics/${clinic}/holidays/custom`)
      .set(auth(owner))
      .send({
        name: 'Congresso',
        type: 'closure',
        startDate: '2027-09-13',
        endDate: '2027-09-14',
      })
      .expect(201);
    const id = (created.body as { id: string }).id;

    const moved = await t
      .http()
      .put(`/clinics/${clinic}/holidays/custom/${id}`)
      .set(auth(owner))
      .send({ startDate: '2027-09-20' })
      .expect(200);
    expect(moved.body).toMatchObject({
      startDate: '2027-09-20',
      endDate: '2027-09-21',
    });

    await t
      .http()
      .delete(`/clinics/${clinic}/holidays/custom/${id}`)
      .set(auth(owner))
      .expect(204);
    expect(
      (await calendar('2027-09-01', '2027-09-30')).filter(
        (d) => d.source === 'clinic',
      ),
    ).toEqual([]);
  });
});
