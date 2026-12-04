import { createTestApp, signUp, TestApp } from './support/test-app';

interface Occurrence {
  date: string;
  start: string;
  end: string;
  status: 'scheduled' | 'skipped';
  reason?: string;
}

interface Preview {
  durationMinutes: number;
  scheduled: number;
  complete: boolean;
  occurrences: Occurrence[];
}

interface Appointment {
  id: string;
  startTime: string;
  endTime: string;
  status: string;
  seriesId: string | null;
}

/**
 * Packages of sessions over HTTP on a real Postgres. São Paulo is UTC−3,
 * so 09:00 local = 12:00Z. 21/04/2027 (Wednesday) is Tiradentes.
 */
describe('Appointment series (e2e)', () => {
  let t: TestApp;
  let owner: string;
  let otherOwner: string;
  let clinic: string;
  let professional: string;
  let patient: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const rule = {
    startDate: '2027-04-19',
    startTime: '09:00',
    weekdays: [1, 3],
    durationMinutes: 60,
    sessions: 4,
  };

  const preview = (body: Record<string, unknown>, token = owner) =>
    t
      .http()
      .post(`/clinics/${clinic}/appointment-series/preview`)
      .set(auth(token))
      .send({ professionalId: professional, ...body });

  const listSeries = async (seriesId: string) =>
    (
      await t
        .http()
        .get(`/clinics/${clinic}/appointment-series/${seriesId}`)
        .set(auth(owner))
        .expect(200)
    ).body as { appointments: Appointment[]; sessions: number };

  beforeAll(async () => {
    t = await createTestApp();
    owner = (await signUp(t, 'Serie')).token;
    otherOwner = (await signUp(t, 'Outra')).token;
    clinic = (
      (
        await t
          .http()
          .post('/clinics')
          .set(auth(owner))
          .send({ name: 'Clínica Pacotes' })
          .expect(201)
      ).body as { id: string }
    ).id;
    await t
      .http()
      .post('/clinics')
      .set(auth(otherOwner))
      .send({ name: 'Outra' })
      .expect(201);
    professional = (
      (
        await t
          .http()
          .post(`/clinics/${clinic}/professionals`)
          .set(auth(owner))
          .send({
            firstName: 'Paula',
            lastName: 'Pacote',
            specialty: 'Fisioterapia',
            email: `paula.${Date.now()}@example.test`,
            workDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
            workStartTime: '08:00',
            workEndTime: '12:00',
          })
          .expect(201)
      ).body as { id: string }
    ).id;
    patient = (
      (
        await t
          .http()
          .post(`/clinics/${clinic}/patients`)
          .set(auth(owner))
          .send({ firstName: 'Paciente', lastName: 'Pacote' })
          .expect(201)
      ).body as { id: string }
    ).id;
  });

  afterAll(async () => {
    await t?.close();
  });

  let seriesId: string;
  let sessions: Appointment[];

  it('previews the package skipping Tiradentes', async () => {
    const res = await preview(rule).expect(200);
    const body = res.body as Preview;

    expect(body).toMatchObject({ scheduled: 4, complete: true });
    expect(body.occurrences.map((o) => [o.date, o.status, o.reason])).toEqual([
      ['2027-04-19', 'scheduled', undefined],
      ['2027-04-21', 'skipped', 'Clínica fechada: Tiradentes'],
      ['2027-04-26', 'scheduled', undefined],
      ['2027-04-28', 'scheduled', undefined],
      ['2027-05-03', 'scheduled', undefined],
    ]);
    expect(body.occurrences[0].start).toBe('2027-04-19T12:00:00.000Z');
  });

  it('books every previewed session at once', async () => {
    const planned = (
      (await preview(rule).expect(200)).body as Preview
    ).occurrences.filter((o) => o.status === 'scheduled');

    const res = await t
      .http()
      .post(`/clinics/${clinic}/appointment-series`)
      .set(auth(owner))
      .send({
        ...rule,
        professionalId: professional,
        patientId: patient,
        notes: 'Pacote joelho',
        expectedStarts: planned.map((o) => o.start),
      })
      .expect(201);
    seriesId = (res.body as { series: { id: string } }).series.id;

    const series = await listSeries(seriesId);
    sessions = series.appointments;
    expect(series.sessions).toBe(4);
    expect(sessions.map((a) => a.startTime)).toEqual(
      planned.map((o) => o.start),
    );
    expect(sessions.every((a) => a.status === 'pending')).toBe(true);
  });

  it('refuses a confirmation whose preview went stale', async () => {
    const stale = [
      '2027-04-19T12:00:00.000Z',
      '2027-04-26T12:00:00.000Z',
      '2027-04-28T12:00:00.000Z',
      '2027-05-03T12:00:00.000Z',
    ];
    await t
      .http()
      .post(`/clinics/${clinic}/appointment-series`)
      .set(auth(owner))
      .send({ ...rule, professionalId: professional, expectedStarts: stale })
      .expect(409);
  });

  it('moves the remaining sessions to a new time, all or nothing', async () => {
    // A single booking at 11:00 on 03/05 blocks that day at 11:00.
    await t
      .http()
      .post(`/clinics/${clinic}/appointments`)
      .set(auth(owner))
      .send({
        professionalId: professional,
        startTime: '2027-05-03T14:00:00.000Z',
        endTime: '2027-05-03T15:00:00.000Z',
      })
      .expect(201);

    const refused = await t
      .http()
      .post(`/clinics/${clinic}/appointment-series/${seriesId}/reschedule`)
      .set(auth(owner))
      .send({ fromAppointmentId: sessions[1].id, startTime: '11:00' })
      .expect(409);
    expect((refused.body as { refused: string[] }).refused).toEqual([
      '03/05/2027: Profissional já tem atendimento',
    ]);
    expect((await listSeries(seriesId)).appointments[1].startTime).toBe(
      '2027-04-26T12:00:00.000Z',
    );

    await t
      .http()
      .post(`/clinics/${clinic}/appointment-series/${seriesId}/reschedule`)
      .set(auth(owner))
      .send({ fromAppointmentId: sessions[1].id, startTime: '10:00' })
      .expect(200, { moved: 3 });

    const moved = (await listSeries(seriesId)).appointments;
    expect(moved.map((a) => [a.startTime, a.endTime])).toEqual([
      ['2027-04-19T12:00:00.000Z', '2027-04-19T13:00:00.000Z'],
      ['2027-04-26T13:00:00.000Z', '2027-04-26T14:00:00.000Z'],
      ['2027-04-28T13:00:00.000Z', '2027-04-28T14:00:00.000Z'],
      ['2027-05-03T13:00:00.000Z', '2027-05-03T14:00:00.000Z'],
    ]);
  });

  it('cancels a session and the following ones, keeping the earlier ones', async () => {
    await t
      .http()
      .post(`/clinics/${clinic}/appointment-series/${seriesId}/cancel`)
      .set(auth(owner))
      .send({ fromAppointmentId: sessions[2].id })
      .expect(200, { cancelled: 2 });

    expect(
      (await listSeries(seriesId)).appointments.map((a) => a.status),
    ).toEqual(['pending', 'pending', 'cancelled', 'cancelled']);
  });

  it('refuses a bulk move when a session went to another professional', async () => {
    const other = (
      (
        await t
          .http()
          .post(`/clinics/${clinic}/professionals`)
          .set(auth(owner))
          .send({
            firstName: 'Bruno',
            lastName: 'Outro',
            specialty: 'Fisioterapia',
            email: `bruno.${Date.now()}@example.test`,
            workDays: ['monday'],
            workStartTime: '08:00',
            workEndTime: '12:00',
          })
          .expect(201)
      ).body as { id: string }
    ).id;
    const june = {
      ...rule,
      startDate: '2027-06-07',
      weekdays: [1],
      sessions: 2,
    };
    const planned = (
      (await preview(june).expect(200)).body as Preview
    ).occurrences.filter((o) => o.status === 'scheduled');
    const created = await t
      .http()
      .post(`/clinics/${clinic}/appointment-series`)
      .set(auth(owner))
      .send({
        ...june,
        professionalId: professional,
        expectedStarts: planned.map((o) => o.start),
      })
      .expect(201);
    const id = (created.body as { series: { id: string } }).series.id;
    const [first, second] = (await listSeries(id)).appointments;

    await t
      .http()
      .put(`/clinics/${clinic}/appointments/${second.id}`)
      .set(auth(owner))
      .send({ professionalId: other })
      .expect(200);

    await t
      .http()
      .post(`/clinics/${clinic}/appointment-series/${id}/reschedule`)
      .set(auth(owner))
      .send({ fromAppointmentId: first.id, startTime: '10:00' })
      .expect(422);
  });

  it('rejects a patient or appointment type outside the clinic', async () => {
    await preview({
      ...rule,
      patientId: '00000000-0000-4000-8000-000000000001',
    }).expect(422);
    await preview({
      ...rule,
      durationMinutes: undefined,
      appointmentTypeId: '00000000-0000-4000-8000-000000000002',
    }).expect(422);
  });

  it('validates the rule and keeps other clinics out', async () => {
    await preview({ ...rule, weekdays: [7] }).expect(400);
    await preview({ ...rule, sessions: 0 }).expect(400);
    await preview({ ...rule, startTime: '9h' }).expect(400);
    await preview(rule, otherOwner).expect(403);
    await t
      .http()
      .post(`/clinics/${clinic}/appointment-series/${seriesId}/cancel`)
      .set(auth(owner))
      .send({ fromAppointmentId: '00000000-0000-4000-8000-000000000000' })
      .expect(422);
  });
});
