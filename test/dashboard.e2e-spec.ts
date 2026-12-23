import { DataSource } from 'typeorm';
import { APPOINTMENTS_CLOCK } from '../src/modules/appointments/services/appointments/appointments.service';
import { DASHBOARD_CLOCK } from '../src/modules/dashboard/services/dashboard.service';
import {
  createTestApp,
  signUp,
  TestApp,
  firstAccess,
} from './support/test-app';

interface Dashboard {
  date: string;
  timeZone: string;
  scope: 'clinic' | 'professional';
  holiday: { name: string; closed: boolean } | null;
  totals: Record<string, number>;
  agenda: Array<{
    id: string;
    startTime: string;
    status: string;
    patientName: string | null;
    professionalName: string | null;
  }>;
  week: Array<{ date: string; count: number }>;
  attendance: { attended: number; missed: number; noShowRate: number | null };
  pendingRecords: {
    total: number;
    items: Array<{
      appointmentId: string;
      patientName: string;
      hasDraft: boolean;
    }>;
  } | null;
}

/**
 * The home screen's day summary over HTTP on Postgres: role scoping, the
 * clinic's time zone and the "finished but not signed" list.
 */
describe('Dashboard (e2e)', () => {
  let t: TestApp;
  let db: DataSource;
  let owner: string;
  let clinic: string;
  let ana: { id: string; token: string };
  let beto: { id: string; token: string };
  let carla: string;
  let davi: string;
  const ids: Record<string, string> = {};

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const DAY = '2027-03-02'; // Tuesday

  const professional = async (firstName: string) => {
    const email = `${firstName.toLowerCase()}.${Date.now()}@example.test`;
    const created = await t
      .http()
      .post(`/clinics/${clinic}/professionals`)
      .set(auth(owner))
      .send({
        firstName,
        lastName: 'Fisio',
        specialty: 'Fisioterapia',
        email,
        workDays: ['monday', 'tuesday'],
        workStartTime: '07:00',
        workEndTime: '22:00',
      })
      .expect(201);
    const body = created.body as { id: string; tempPassword: string };
    const accessToken = await firstAccess(t, email, body.tempPassword);
    return {
      id: body.id,
      token: accessToken,
    };
  };

  const patient = async (firstName: string) =>
    (
      (
        await t
          .http()
          .post(`/clinics/${clinic}/patients`)
          .set(auth(owner))
          .send({ firstName, lastName: 'Paciente' })
          .expect(201)
      ).body as { id: string }
    ).id;

  const book = async (
    key: string,
    professionalId: string,
    patientId: string,
    date: string,
    time: string,
    status?: string,
  ) => {
    const start = `${date}T${time}:00-03:00`;
    const [h, m] = time.split(':').map(Number);
    const end = `${date}T${String(h).padStart(2, '0')}:${String(m + 50).padStart(2, '0')}:00-03:00`;
    const id = (
      (
        await t
          .http()
          .post(`/clinics/${clinic}/appointments`)
          .set(auth(owner))
          .send({ professionalId, patientId, startTime: start, endTime: end })
          .expect(201)
      ).body as { id: string }
    ).id;
    if (status) {
      await db.query(
        `UPDATE "appointments" SET "status" = $1 WHERE "id" = $2`,
        [status, id],
      );
    }
    ids[key] = id;
    return id;
  };

  const staff = async (name: string, role: string) => {
    const account = await signUp(t, name);
    await db.query(
      `UPDATE "users" SET "role" = $1, "clinicId" = $2 WHERE "id" = $3`,
      [role, clinic, account.userId],
    );
    return account.token;
  };

  const dashboard = async (token: string, date = DAY) =>
    (
      await t
        .http()
        .get(`/clinics/${clinic}/dashboard`)
        .query({ date })
        .set(auth(token))
        .expect(200)
    ).body as Dashboard;

  beforeAll(async () => {
    // "Today" in the clinic is the evening of DAY (18:00 in São Paulo).
    t = await createTestApp({
      override: (builder) =>
        builder
          .overrideProvider(DASHBOARD_CLOCK)
          .useValue(() => new Date('2027-03-02T21:00:00Z'))
          // The same "now" decides which sessions may already be finished.
          .overrideProvider(APPOINTMENTS_CLOCK)
          .useValue(() => new Date('2027-03-02T21:00:00Z')),
    });
    db = t.app.get(DataSource);
    owner = (await signUp(t, 'Dona')).token;
    clinic = (
      (
        await t
          .http()
          .post('/clinics')
          .set(auth(owner))
          .send({ name: 'Clínica Painel' })
          .expect(201)
      ).body as { id: string }
    ).id;
    ana = await professional('Ana');
    beto = await professional('Beto');
    carla = await patient('Carla');
    davi = await patient('Davi');

    // The day itself.
    await book('anaMorning', ana.id, carla, DAY, '08:00', 'confirmed');
    await book('anaNine', ana.id, davi, DAY, '09:00');
    await book('anaCancelled', ana.id, davi, DAY, '10:00', 'cancelled');
    // 21:00 in São Paulo is already the next day in UTC.
    await book('anaNight', ana.id, carla, DAY, '21:00', 'confirmed');
    await book('betoMorning', beto.id, davi, DAY, '08:00', 'confirmed');
    // Next Monday, still inside the 7-day strip.
    await book('nextMonday', ana.id, carla, '2027-03-08', '08:00');

    // A week earlier: three finished sessions with different record states.
    await book('noRecord', ana.id, carla, '2027-02-23', '08:00', 'completed');
    await book('withDraft', ana.id, davi, '2027-02-23', '09:00', 'completed');
    await book('signed', ana.id, carla, '2027-02-23', '10:00', 'completed');
    await book('missed', ana.id, davi, '2027-02-16', '08:00', 'no_show');

    await t
      .http()
      .post(`/clinics/${clinic}/evolutions`)
      .set(auth(ana.token))
      .send({ appointmentId: ids.withDraft, subjective: 'Rascunho.' })
      .expect(201);
    const signed = (
      await t
        .http()
        .post(`/clinics/${clinic}/evolutions`)
        .set(auth(ana.token))
        .send({ appointmentId: ids.signed, subjective: 'Sessão completa.' })
        .expect(201)
    ).body as { id: string };
    await t
      .http()
      .post(`/clinics/${clinic}/evolutions/${signed.id}/sign`)
      .set(auth(ana.token))
      .expect(200);
  });

  afterAll(async () => {
    await t?.close();
  });

  it('shows the whole clinic to the owner, in local time order, with names', async () => {
    const body = await dashboard(owner);

    expect(body).toMatchObject({
      date: DAY,
      timeZone: 'America/Sao_Paulo',
      scope: 'clinic',
      holiday: null,
    });
    expect(body.totals).toEqual({
      scheduled: 4,
      pending: 1,
      confirmed: 3,
      completed: 0,
      noShow: 0,
      cancelled: 1,
    });
    expect(body.agenda.map((a) => a.id)).toEqual(
      expect.arrayContaining([ids.anaMorning, ids.betoMorning]),
    );
    expect(body.agenda.slice(2).map((a) => a.id)).toEqual([
      ids.anaNine,
      ids.anaNight,
    ]);
    expect(body.agenda.map((a) => a.id)).not.toContain(ids.anaCancelled);
    expect(body.agenda[3]).toMatchObject({
      patientName: 'Carla Paciente',
      professionalName: 'Ana Fisio',
    });
  });

  it('limits a professional to their own agenda', async () => {
    const body = await dashboard(ana.token);

    expect(body.scope).toBe('professional');
    expect(body.agenda.map((a) => a.id)).toEqual([
      ids.anaMorning,
      ids.anaNine,
      ids.anaNight,
    ]);
    expect(body.totals.scheduled).toBe(3);

    const other = await dashboard(beto.token);
    expect(other.agenda.map((a) => a.id)).toEqual([ids.betoMorning]);
    expect(other.pendingRecords).toMatchObject({ total: 0, items: [] });
  });

  it('counts the coming week by local day', async () => {
    const body = await dashboard(owner);

    expect(body.week).toHaveLength(7);
    expect(body.week[0]).toEqual({ date: DAY, count: 4 });
    expect(body.week[1]).toEqual({ date: '2027-03-03', count: 0 });
    expect(body.week[6]).toEqual({ date: '2027-03-08', count: 1 });
  });

  it('lists finished sessions without a signed record, drafts included', async () => {
    const body = await dashboard(owner);

    expect(body.pendingRecords?.total).toBe(2);
    expect(body.pendingRecords?.items).toEqual([
      expect.objectContaining({
        appointmentId: ids.withDraft,
        patientName: 'Davi Paciente',
        hasDraft: true,
      }),
      expect.objectContaining({
        appointmentId: ids.noRecord,
        patientName: 'Carla Paciente',
        hasDraft: false,
      }),
    ]);
  });

  it('keeps the follow-up lists on today while browsing other days', async () => {
    const yesterday = await dashboard(owner, '2027-03-01');
    expect(yesterday.agenda).toEqual([]);
    expect(yesterday.pendingRecords?.total).toBe(2);
    expect(yesterday.attendance).toMatchObject({ attended: 3, missed: 1 });

    // Without a date the clinic's today (from the clock) is used.
    const today = (
      await t
        .http()
        .get(`/clinics/${clinic}/dashboard`)
        .set(auth(owner))
        .expect(200)
    ).body as Dashboard;
    expect(today.date).toBe(DAY);
  });

  it('reports attendance over the last 30 days', async () => {
    const body = await dashboard(owner);

    expect(body.attendance).toMatchObject({
      attended: 3,
      missed: 1,
      noShowRate: 0.25,
    });
  });

  it('hides the pending records list from reception', async () => {
    const reception = await staff('Recepcao', 'receptionist');
    const body = await dashboard(reception);

    expect(body.scope).toBe('clinic');
    expect(body.pendingRecords).toBeNull();
    expect(body.agenda).toHaveLength(4);
  });

  it('flags holidays on the selected day', async () => {
    const body = await dashboard(owner, '2027-04-21');

    expect(body.holiday).toMatchObject({ closed: true });
    expect(body.holiday?.name).toMatch(/Tiradentes/);
  });

  it('rejects patients, other clinics and malformed dates', async () => {
    const patientUser = await staff('Paciente', 'patient');
    await t
      .http()
      .get(`/clinics/${clinic}/dashboard`)
      .set(auth(patientUser))
      .expect(403);

    const stranger = (await signUp(t, 'Outra')).token;
    await t
      .http()
      .get(`/clinics/${clinic}/dashboard`)
      .set(auth(stranger))
      .expect(403);

    await t
      .http()
      .get(`/clinics/${clinic}/dashboard`)
      .query({ date: '2027-02-30' })
      .set(auth(owner))
      .expect(400);
  });
});
