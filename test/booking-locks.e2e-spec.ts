import { DataSource } from 'typeorm';
import type { Test } from 'supertest';
import { createTestApp, signUp, TestApp } from './support/test-app';

/**
 * What a booking does when someone closes the clinic or removes the patient
 * at the same time. The other side is held halfway, with its change written
 * and not committed, so each case always hits the same moment.
 */
describe('Bookings against what ends meanwhile (e2e)', () => {
  let t: TestApp;
  let db: DataSource;
  let owner: { Authorization: string };
  let clinic: string;
  let professional: string;

  const send = (method: 'post' | 'put', path: string, body: object) =>
    t.http()[method](`/clinics/${clinic}${path}`).set(owner).send(body);

  const created = async (path: string, body: object) =>
    ((await send('post', path, body).expect(201)).body as { id: string }).id;

  const patient = (firstName: string) => created('/patients', { firstName });

  const hour = (start: string) => ({
    startTime: start,
    endTime: new Date(new Date(start).getTime() + 3_600_000).toISOString(),
  });

  /** A package ready to confirm, with the dates the preview gave. */
  const previewed = async (patientId: string) => {
    const rule = {
      professionalId: professional,
      patientId,
      weekdays: [3],
      startTime: '09:00',
      durationMinutes: 50,
      sessions: 3,
      startDate: '2027-03-03',
    };
    const preview = await send('post', '/appointment-series/preview', rule);
    expect(preview.status).toBe(200);
    const { occurrences } = preview.body as {
      occurrences: Array<{ start: string; status: string }>;
    };
    return {
      ...rule,
      expectedStarts: occurrences
        .filter((o) => o.status === 'scheduled')
        .map((o) => o.start),
    };
  };

  /**
   * Runs the statements, lets the request arrive and stop at them, and only
   * then commits. Fails if the request does not wait at all.
   */
  const meanwhile = async (
    statements: Array<[string, string]>,
    request: Test,
  ) => {
    const other = db.createQueryRunner();
    await other.startTransaction();
    try {
      for (const [sql, id] of statements) await other.query(sql, [id]);
      const answer = request.then((response) => response);
      for (let tries = 0; ; tries++) {
        const [{ waiting }] = await db.query<Array<{ waiting: number }>>(
          `SELECT count(*)::int AS waiting FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        if (waiting > 0) break;
        if (tries === 100) throw new Error('The request did not wait');
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await other.commitTransaction();
      const response = await answer;
      const { message } = response.body as { message: string };
      return { status: response.status, message };
    } finally {
      if (other.isTransactionActive) await other.rollbackTransaction();
      await other.release();
    }
  };

  const closing = (): Array<[string, string]> => [
    [`SELECT "id" FROM "clinics" WHERE "id" = $1 FOR UPDATE`, clinic],
    [`UPDATE "clinics" SET "isActive" = false WHERE "id" = $1`, clinic],
  ];
  const removing = (id: string): Array<[string, string]> => [
    [`SELECT "id" FROM "patients" WHERE "id" = $1 FOR UPDATE`, id],
    [`UPDATE "patients" SET "isActive" = false WHERE "id" = $1`, id],
  ];

  const ahead = async () => {
    const [{ total }] = await db.query<Array<{ total: number }>>(
      `SELECT count(*)::int AS total FROM "appointments"
        WHERE "clinicId" = $1 AND "endTime" > now()`,
      [clinic],
    );
    return total;
  };

  beforeAll(async () => {
    t = await createTestApp();
    db = t.app.get(DataSource);
  });

  beforeEach(async () => {
    owner = { Authorization: `Bearer ${(await signUp(t, 'Dona')).token}` };
    const opened = await t
      .http()
      .post('/clinics')
      .set(owner)
      .send({ name: 'Clínica Corrida' })
      .expect(201);
    clinic = (opened.body as { id: string }).id;
    professional = await created('/professionals', {
      firstName: 'Ana',
      lastName: 'Fisio',
      specialty: 'Pilates',
      email: `ana.${clinic}@example.test`,
    });
  });

  afterAll(async () => {
    await t?.close();
  });

  describe('while the clinic closes', () => {
    const closed = { status: 409, message: 'Esta clínica foi fechada' };

    it('books nothing', async () => {
      const patientId = await patient('Carla');
      const booking = send('post', '/appointments', {
        professionalId: professional,
        patientId,
        ...hour('2027-03-10T14:00:00Z'),
      });
      expect(await meanwhile(closing(), booking)).toEqual(closed);
      expect(await ahead()).toBe(0);
    });

    it('books no package', async () => {
      const dto = await previewed(await patient('Carla'));
      const booking = send('post', '/appointment-series', dto);
      expect(await meanwhile(closing(), booking)).toEqual(closed);
      expect(await ahead()).toBe(0);
    });

    it('brings no old booking back to the agenda', async () => {
      const old = await created('/appointments', {
        professionalId: professional,
        patientId: await patient('Carla'),
        ...hour('2026-03-04T14:00:00Z'),
      });
      const move = send(
        'put',
        `/appointments/${old}`,
        hour('2027-03-10T14:00:00Z'),
      );
      expect(await meanwhile(closing(), move)).toEqual(closed);
      expect(await ahead()).toBe(0);
    });
  });

  describe('while the patient is removed', () => {
    const gone = {
      status: 422,
      message: 'Paciente não encontrado nesta clínica',
    };

    it('books no package', async () => {
      const patientId = await patient('Carla');
      const dto = await previewed(patientId);
      const booking = send('post', '/appointment-series', dto);
      expect(await meanwhile(removing(patientId), booking)).toEqual(gone);
      expect(await ahead()).toBe(0);
    });

    it.each([
      ['only the patient changes', {}],
      ['the time changes too', hour('2027-03-11T14:00:00Z')],
    ])('does not receive the booking of someone else: %s', async (_, time) => {
      const current = await patient('Carla');
      const next = await patient('Bruna');
      const id = await created('/appointments', {
        professionalId: professional,
        patientId: current,
        ...hour('2027-03-10T14:00:00Z'),
      });
      const swap = send('put', `/appointments/${id}`, {
        patientId: next,
        ...time,
      });
      expect(await meanwhile(removing(next), swap)).toEqual(gone);
      const [kept] = await db.query<Array<{ patientId: string }>>(
        `SELECT "patientId" FROM "appointments" WHERE "id" = $1`,
        [id],
      );
      expect(kept.patientId).toBe(current);
    });
  });
});
