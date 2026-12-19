import { createTestApp, signUp, TestApp } from './support/test-app';

/** Null clears an optional field and is refused, with a reason, for the rest. */
describe('Null in updates (e2e)', () => {
  let t: TestApp;
  let clinic: string;
  let owner: { Authorization: string };
  const ids: Record<string, string> = {};

  const send = (method: 'post' | 'put', path: string, body: object) =>
    t.http()[method](`/clinics${path}`).set(owner).send(body);

  const create = async (path: string, body: object) =>
    (
      (await send('post', path, body).expect(201)).body as {
        id: string;
      }
    ).id;

  beforeAll(async () => {
    t = await createTestApp();
    owner = { Authorization: `Bearer ${(await signUp(t, 'Dona')).token}` };
    clinic = await create('', { name: 'Clínica Nulos', phone: '1133334444' });
    ids.professionals = await create(`/${clinic}/professionals`, {
      firstName: 'Ana',
      lastName: 'Fisio',
      specialty: 'Pilates',
      email: 'ana.nulos@example.test',
      licenseNumber: 'CREFITO-0',
    });
    ids.patients = await create(`/${clinic}/patients`, {
      firstName: 'Carla',
      phone: '11 99999-0000',
    });
    ids['appointment-types'] = await create(`/${clinic}/appointment-types`, {
      name: 'Sessão',
      durationMinutes: 50,
      defaultPrice: 150,
    });
    ids['holidays/custom'] = await create(`/${clinic}/holidays/custom`, {
      name: 'Reforma',
      type: 'closure',
      startDate: '2027-08-02',
    });
    ids.appointments = await create(`/${clinic}/appointments`, {
      professionalId: ids.professionals,
      patientId: ids.patients,
      startTime: '2027-03-01T13:00:00Z',
      endTime: '2027-03-01T13:50:00Z',
      notes: 'Primeira vez',
      value: 150,
    });
  });

  afterAll(async () => {
    await t?.close();
  });

  const pathOf = (resource: string) =>
    resource === 'clinic'
      ? `/${clinic}`
      : `/${clinic}/${resource}/${ids[resource]}`;

  it.each([
    ['clinic', ['name', 'timeZone', 'observesOptionalHolidays']],
    ['clinic', ['numberOfRooms', 'numberOfProfessionals', 'numberOfPatients']],
    ['professionals', ['firstName', 'lastName', 'specialty']],
    ['professionals', ['maxConcurrentAppointments']],
    ['patients', ['firstName']],
    ['appointment-types', ['name', 'durationMinutes', 'isActive']],
    ['holidays/custom', ['name', 'type', 'startDate', 'endDate']],
    ['holidays/custom', ['recurringYearly']],
    ['appointments', ['professionalId', 'startTime', 'endTime']],
  ])('%s: refuses null in %j', async (resource, fields) => {
    for (const field of fields) {
      const { status } = await send('put', pathOf(resource), {
        [field]: null,
      });
      expect([field, status]).toEqual([field, 400]);
    }
  });

  it.each([
    ['clinic', { email: 'novo@example.test' }, { phone: '1133334444' }],
    ['professionals', { phone: '1' }, { licenseNumber: 'CREFITO-0' }],
    ['patients', { email: 'c@example.test' }, { phone: '11 99999-0000' }],
    ['appointments', { value: 160 }, { notes: 'Primeira vez' }],
  ])(
    '%s: answers what was left out as it is stored',
    async (resource, change, kept) => {
      const response = await send('put', pathOf(resource), change).expect(200);
      expect(response.body).toMatchObject({ ...change, ...kept });
    },
  );

  it.each([
    ['clinic', ['phone', 'email', 'address', 'description']],
    ['professionals', ['phone', 'licenseNumber', 'workStartTime']],
    ['patients', ['phone', 'email', 'dateOfBirth', 'lastName']],
    ['appointment-types', ['defaultPrice']],
    ['appointments', ['notes', 'value', 'patientId', 'appointmentTypeId']],
  ])('%s: null clears %j', async (resource, fields) => {
    const body = Object.fromEntries(fields.map((field) => [field, null]));
    const saved = await send('put', pathOf(resource), body).expect(200);
    expect(saved.body).toMatchObject(body);
  });

  it('takes whole numbers only for the size of the clinic', async () => {
    await send('put', pathOf('clinic'), { numberOfRooms: 1.5 }).expect(400);
    await send('put', pathOf('clinic'), { numberOfRooms: 3e9 }).expect(400);
    await send('put', pathOf('clinic'), { numberOfRooms: 3 }).expect(200);
  });
});
