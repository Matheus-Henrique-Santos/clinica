import { APPOINTMENTS_CLOCK } from '../src/modules/appointments/services/appointments/appointments.service';
import { ReportService } from '../src/modules/reports/services/report.service';
import { createTestApp, signUp, TestApp } from './support/test-app';

describe('Price of the sessions, from the booking to the report (e2e)', () => {
  let t: TestApp;
  let owner: { Authorization: string };
  let clinic: string;
  let professionalId: string;

  const post = (path: string, body: object) =>
    t.http().post(path).set(owner).send(body);

  beforeAll(async () => {
    t = await createTestApp({
      // Sessions in 2027 are finished here: "now" is after all of them.
      override: (builder) =>
        builder
          .overrideProvider(APPOINTMENTS_CLOCK)
          .useValue(() => new Date('2028-01-01T00:00:00Z')),
    });
    owner = { Authorization: `Bearer ${(await signUp(t, 'Olga')).token}` };
    const created = await post('/clinics', { name: 'Clínica Valor' });
    clinic = (created.body as { id: string }).id;
    const professional = await post(`/clinics/${clinic}/professionals`, {
      firstName: 'Rafael',
      lastName: 'Souza',
      specialty: 'Fisioterapia',
      email: 'rafael.valor@example.test',
    }).expect(201);
    professionalId = (professional.body as { id: string }).id;
  });

  afterAll(async () => {
    await t?.close();
  });

  const finish = async (id: string) => {
    for (const status of ['confirmed', 'completed']) {
      await t
        .http()
        .put(`/clinics/${clinic}/appointments/${id}/status`)
        .set(owner)
        .send({ status })
        .expect(200);
    }
  };

  it('adds up single sessions and packages, and follows a correction', async () => {
    const single = await post(`/clinics/${clinic}/appointments`, {
      professionalId,
      startTime: '2027-03-09T13:00:00Z',
      endTime: '2027-03-09T14:00:00Z',
      value: 120.5,
    }).expect(201);
    const singleId = (single.body as { id: string }).id;

    const rule = {
      professionalId,
      durationMinutes: 50,
      startDate: '2027-03-10',
      startTime: '10:00',
      weekdays: [3],
      sessions: 2,
    };
    const preview = await post(
      `/clinics/${clinic}/appointment-series/preview`,
      rule,
    ).expect(200);
    const { occurrences } = preview.body as {
      occurrences: { start: string }[];
    };
    const series = await post(`/clinics/${clinic}/appointment-series`, {
      ...rule,
      value: 90,
      expectedStarts: occurrences.map(({ start }) => start),
    }).expect(201);
    const { appointments } = series.body as {
      appointments: { id: string }[];
    };
    expect(appointments).toHaveLength(2);

    for (const id of [singleId, ...appointments.map((a) => a.id)]) {
      await finish(id);
    }
    await t
      .http()
      .put(`/clinics/${clinic}/appointments/${singleId}`)
      .set(owner)
      .send({ value: 130 })
      .expect(200);

    const report = await t.app
      .get(ReportService)
      .generateFinancialReport(
        clinic,
        new Date('2027-03-01T03:00:00Z'),
        new Date('2027-04-01T02:59:59Z'),
      );
    const total = report.data.reduce(
      (sum, row) => sum + Number(row['Valor Total']),
      0,
    );
    expect(total).toBe(130 + 2 * 90);
  });

  it.each([-1, 10.999, 100_000_000, 'cento'])(
    'refuses %p as a price',
    async (value) => {
      await post(`/clinics/${clinic}/appointments`, {
        professionalId,
        startTime: '2027-03-11T13:00:00Z',
        endTime: '2027-03-11T14:00:00Z',
        value,
      }).expect(400);
    },
  );
});
