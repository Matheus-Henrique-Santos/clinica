import { createTestApp, signUp, TestApp } from './support/test-app';

type Patient = {
  id: string;
  firstName: string;
  lastName: string | null;
  phone: string | null;
};

/**
 * Updating a patient: optional fields can be cleared with null, the name cannot.
 */
describe('Patients update (e2e)', () => {
  let t: TestApp;
  let token: string;
  let clinic: string;
  let patient: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const update = (body: object) =>
    t
      .http()
      .put(`/clinics/${clinic}/patients/${patient}`)
      .set(auth())
      .send(body);

  beforeAll(async () => {
    t = await createTestApp();
    token = (await signUp(t, 'Paula')).token;

    const created = await t
      .http()
      .post('/clinics')
      .set(auth())
      .send({ name: 'Clínica Update' })
      .expect(201);
    clinic = (created.body as { id: string }).id;

    const registered = await t
      .http()
      .post(`/clinics/${clinic}/patients`)
      .set(auth())
      .send({ firstName: 'Helena', lastName: 'Lima', phone: '11 99999-0000' })
      .expect(201);
    patient = (registered.body as { id: string }).id;
  });

  afterAll(async () => {
    await t.close();
  });

  it.each([
    ['null', null],
    ['blank', ''],
    ['not a string', 42],
  ])(
    'rejects a %s first name with 400 and keeps the stored one',
    async (_, firstName) => {
      const response = await update({ firstName }).expect(400);

      expect(JSON.stringify(response.body)).toContain('firstName');

      const stored = await t
        .http()
        .get(`/clinics/${clinic}/patients/${patient}`)
        .set(auth())
        .expect(200);
      expect((stored.body as Patient).firstName).toBe('Helena');
    },
  );

  it('clears nullable fields and leaves out the ones not sent', async () => {
    const response = await update({ lastName: null, phone: null }).expect(200);

    expect(response.body).toMatchObject({
      firstName: 'Helena',
      lastName: null,
      phone: null,
    });

    const stored = await t
      .http()
      .get(`/clinics/${clinic}/patients/${patient}`)
      .set(auth())
      .expect(200);
    expect(stored.body).toMatchObject({
      firstName: 'Helena',
      lastName: null,
      phone: null,
    });
  });

  it('renames the patient', async () => {
    const response = await update({ firstName: 'Helena Maria' }).expect(200);

    expect((response.body as Patient).firstName).toBe('Helena Maria');
  });
});
