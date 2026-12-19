import { DataSource } from 'typeorm';
import { AuditTimestampsWithTimeZone1797699600000 } from '../src/database/migrations/1797699600000-AuditTimestampsWithTimeZone';
import { createTestApp, signUp, TestApp } from './support/test-app';

/**
 * The database and the API in different time zones, as on a computer in
 * Brazil with PostgreSQL in Docker (UTC). Tokyo differs from both, so the
 * test also means something when run on either.
 */
describe('Audit timestamps (e2e)', () => {
  const pgOptions = process.env.PGOPTIONS;
  let t: TestApp;
  let db: DataSource;
  let clinic: string;
  let patient: string;
  let professional: string;
  let owner: { Authorization: string };
  let author: { Authorization: string };

  const post = async (path: string, session: object, body: object) =>
    (
      await t
        .http()
        .post(path)
        .set(session as Record<string, string>)
        .send(body)
        .expect(201)
    ).body as { id: string; tempPassword?: string; access_token: string };

  beforeAll(async () => {
    process.env.PGOPTIONS = '-c timezone=Asia/Tokyo';
    t = await createTestApp();
    db = t.app.get(DataSource);
    owner = { Authorization: `Bearer ${(await signUp(t, 'Dona')).token}` };
    clinic = (await post('/clinics', owner, { name: 'Clínica Horários' })).id;
    const email = 'ana.horarios@example.test';
    const hired = await post(`/clinics/${clinic}/professionals`, owner, {
      firstName: 'Ana',
      lastName: 'Fisio',
      specialty: 'Fisioterapia',
      email,
      workDays: ['monday'],
      workStartTime: '08:00',
      workEndTime: '18:00',
    });
    professional = hired.id;
    const login = await post(
      '/auth/login',
      {},
      { email, password: hired.tempPassword },
    );
    author = { Authorization: `Bearer ${login.access_token}` };
    patient = (
      await post(`/clinics/${clinic}/patients`, owner, {
        firstName: 'Carla',
        lastName: 'Paciente',
      })
    ).id;
  });

  afterAll(async () => {
    await t?.close();
    if (pgOptions === undefined) delete process.env.PGOPTIONS;
    else process.env.PGOPTIONS = pgOptions;
  });

  it('runs with the database in another time zone', async () => {
    const [row] = await db.query<Array<{ TimeZone: string }>>('SHOW timezone');
    expect(row.TimeZone).toBe('Asia/Tokyo');
  });

  it('shows accesses and addenda at the time they happened', async () => {
    const before = Date.now();
    const appointment = await post(`/clinics/${clinic}/appointments`, owner, {
      professionalId: professional,
      patientId: patient,
      startTime: '2027-03-01T10:00:00-03:00',
      endTime: '2027-03-01T10:50:00-03:00',
    });
    const evolution = await post(`/clinics/${clinic}/evolutions`, author, {
      appointmentId: appointment.id,
      subjective: 'Dor lombar.',
    });
    const path = `/clinics/${clinic}/evolutions/${evolution.id}`;
    await t.http().post(`${path}/sign`).set(author).expect(200);
    await post(`${path}/addenda`, author, { text: 'Trouxe o exame.' });

    const record = await t
      .http()
      .get(`/clinics/${clinic}/patients/${patient}/record`)
      .set(author)
      .expect(200);
    const [written] = (
      record.body as {
        evolutions: Array<{
          createdAt: string;
          updatedAt: string;
          signedAt: string;
          addenda: Array<{ createdAt: string }>;
        }>;
      }
    ).evolutions;
    const log = await t
      .http()
      .get(`/clinics/${clinic}/patients/${patient}/record/access-log`)
      .set(owner)
      .expect(200);
    const accesses = (log.body as Array<{ createdAt: string }>).map(
      (entry) => entry.createdAt,
    );

    expect(accesses.length).toBeGreaterThanOrEqual(3);
    for (const instant of [
      ...accesses,
      written.createdAt,
      written.updatedAt,
      written.signedAt,
      written.addenda[0].createdAt,
    ]) {
      // The clocks of the API and of the database may differ by a little.
      expect(Date.parse(instant)).toBeGreaterThan(before - 5_000);
      expect(Date.parse(instant)).toBeLessThan(Date.now() + 5_000);
    }
  });

  it('keeps the instant of what was recorded before the change', async () => {
    const migration = new AuditTimestampsWithTimeZone1797699600000();
    const runner = db.createQueryRunner();
    const asked = new Date('2026-12-01T12:00:00Z');
    try {
      await migration.down(runner);
      const before = Date.now();
      await runner.query(
        `INSERT INTO "clinical_access_logs" ("clinicId", "patientId", "userId", "action") VALUES ($1, $2, 'antigo', 'view')`,
        [clinic, patient],
      );
      await runner.query(
        `INSERT INTO "patient_chat_messages" ("clinicId", "patientId", "userId", "role", "content", "createdAt") VALUES ($1, $2, 'antigo', 'user', 'Oi', $3)`,
        [clinic, patient, asked],
      );
      await migration.up(runner);

      const [access] = (await runner.query(
        `SELECT "createdAt" FROM "clinical_access_logs" WHERE "userId" = 'antigo'`,
      )) as Array<{ createdAt: Date }>;
      expect(Math.abs(access.createdAt.getTime() - before)).toBeLessThan(5_000);

      const [message] = (await runner.query(
        `SELECT "createdAt" FROM "patient_chat_messages" WHERE "userId" = 'antigo'`,
      )) as Array<{ createdAt: Date }>;
      expect(message.createdAt).toEqual(asked);

      const [appointment] = (await runner.query(
        `SELECT "startTime" FROM "appointments" WHERE "clinicId" = $1`,
        [clinic],
      )) as Array<{ startTime: Date }>;
      expect(appointment.startTime).toEqual(new Date('2027-03-01T13:00:00Z'));
    } finally {
      await runner.release();
    }
  });
});
