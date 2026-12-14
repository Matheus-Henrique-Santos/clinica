import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { AgendaApiAdapter } from '../src/modules/scheduling/agenda-api.adapter';
import { SCHEDULING_PORT } from '../src/modules/scheduling/scheduling.port';
import { createTestApp, signUp, TestApp } from './support/test-app';

const AGENDA_URL = process.env.AGENDA_REAL_URL;
const AGENDA_KEY = process.env.AGENDA_REAL_KEY ?? 'ag_dev_matheus_123';
process.env.AGENDA_WEBHOOK_SECRET ??= 'whsec_e2e_agenda_real_0123456789';

interface Booking {
  id: string;
  resource_id: string;
  status: 'confirmed' | 'cancelled';
  external_ref: string | null;
}

/** Talks to the agenda service directly, as another system sharing it would. */
async function agenda<T>(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
): Promise<{ status: number; body: T }> {
  const response = await fetch(`${AGENDA_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${AGENDA_KEY}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as T };
}

const byRef = async (ref: string) =>
  (
    await agenda<{ data: Booking[] }>(
      'GET',
      `/v1/bookings?external_ref=${encodeURIComponent(ref)}`,
    )
  ).body.data;

/**
 * The agenda-api driver against the real shared agenda service (agenda-api
 * built from its source and started by CI). Skipped when AGENDA_REAL_URL is
 * not set, so a plain `npm run test:e2e` does not need it.
 */
(AGENDA_URL ? describe : describe.skip)(
  'Shared agenda service, real (e2e)',
  () => {
    let t: TestApp;
    let adapter: AgendaApiAdapter;
    let owner: string;
    let clinic: string;
    let professional: string;
    let resourceId: string;

    const auth = () => ({ Authorization: `Bearer ${owner}` });
    const book = (start: string, end: string) =>
      t
        .http()
        .post(`/clinics/${clinic}/appointments`)
        .set(auth())
        .send({ professionalId: professional, startTime: start, endTime: end });

    beforeAll(async () => {
      adapter = new AgendaApiAdapter({
        url: AGENDA_URL ?? '',
        apiKey: AGENDA_KEY,
        timeoutMs: 5000,
        retries: 1,
        retryDelayMs: 50,
        // Every booking made here is already committed or rolled back when
        // the sweep runs.
        orphanGraceMs: 0,
      });
      t = await createTestApp({
        override: (builder) =>
          builder.overrideProvider(SCHEDULING_PORT).useValue(adapter),
      });
      owner = (await signUp(t, 'AgendaReal')).token;
      clinic = (
        (
          await t
            .http()
            .post('/clinics')
            .set(auth())
            .send({ name: 'Clínica Agenda Real' })
            .expect(201)
        ).body as { id: string }
      ).id;
      professional = (
        (
          await t
            .http()
            .post(`/clinics/${clinic}/professionals`)
            .set(auth())
            .send({
              firstName: 'Bruna',
              lastName: 'Teixeira',
              specialty: 'Fisioterapia',
              email: `bruna.${clinic}@example.test`,
              workDays: [
                'monday',
                'tuesday',
                'wednesday',
                'thursday',
                'friday',
              ],
              workStartTime: '08:00',
              workEndTime: '12:00',
            })
            .expect(201)
        ).body as { id: string }
      ).id;
    });

    afterAll(async () => {
      await t?.close();
    });

    const appointmentRow = async (id: string) => {
      const rows: { agendaBookingId: string | null; status: string }[] =
        await t.app
          .get(DataSource)
          .query(
            `SELECT "agendaBookingId", status FROM appointments WHERE id = $1`,
            [id],
          );
      return rows[0];
    };

    let appointmentId: string;

    it('confirms the appointment in the agenda, findable by its external_ref', async () => {
      // Monday 01/03/2027, 09:00 in São Paulo.
      const created = await book(
        '2027-03-01T12:00:00.000Z',
        '2027-03-01T13:00:00.000Z',
      ).expect(201);
      appointmentId = (created.body as { id: string }).id;

      const bookings = await byRef(
        `controlador_agendas:appointment:${appointmentId}`,
      );
      expect(bookings).toHaveLength(1);
      expect(bookings[0].status).toBe('confirmed');
      expect((await appointmentRow(appointmentId)).agendaBookingId).toBe(
        bookings[0].id,
      );
      resourceId = bookings[0].resource_id;
    });

    it('answers 409 and keeps nothing when another system took the slot there', async () => {
      const other = await agenda<Booking>('POST', '/v1/bookings', {
        resource_id: resourceId,
        starts_at: '2027-03-02T12:00:00.000Z',
        ends_at: '2027-03-02T13:00:00.000Z',
        external_ref: 'outro-sistema:consulta:1',
      });
      expect(other.status).toBe(201);

      await book('2027-03-02T12:30:00.000Z', '2027-03-02T13:30:00.000Z').expect(
        409,
      );
      const list = await t
        .http()
        .get(`/clinics/${clinic}/appointments`)
        .query({
          startDate: '2027-03-02T00:00:00.000Z',
          endDate: '2027-03-03T00:00:00.000Z',
        })
        .set(auth())
        .expect(200);
      expect(list.body).toEqual([]);
    });

    it('frees the slot there once the cancellation is committed here', async () => {
      await t
        .http()
        .delete(`/clinics/${clinic}/appointments/${appointmentId}`)
        .set(auth())
        .expect(200);

      const [booking] = await byRef(
        `controlador_agendas:appointment:${appointmentId}`,
      );
      expect(booking.status).toBe('cancelled');
      expect(await appointmentRow(appointmentId)).toEqual({
        agendaBookingId: null,
        status: 'cancelled',
      });
    });

    it('cancels there a booking of ours that no appointment holds, and nothing else', async () => {
      const ghost = `controlador_agendas:appointment:${randomUUID()}`;
      const orphan = await agenda<Booking>('POST', '/v1/bookings', {
        resource_id: resourceId,
        starts_at: '2027-03-03T12:00:00.000Z',
        ends_at: '2027-03-03T13:00:00.000Z',
        external_ref: ghost,
      });
      expect(orphan.status).toBe(201);
      const kept = await book(
        '2027-03-04T12:00:00.000Z',
        '2027-03-04T13:00:00.000Z',
      ).expect(201);
      const keptId = (kept.body as { id: string }).id;

      await expect(
        adapter.sweepOrphans(t.app.get(DataSource).manager),
      ).resolves.toBe(1);

      expect((await byRef(ghost))[0].status).toBe('cancelled');
      expect(
        (await byRef(`controlador_agendas:appointment:${keptId}`))[0].status,
      ).toBe('confirmed');
      expect((await byRef('outro-sistema:consulta:1'))[0].status).toBe(
        'confirmed',
      );
      // A second pass finds nothing left to do.
      await expect(
        adapter.sweepOrphans(t.app.get(DataSource).manager),
      ).resolves.toBe(0);
    });
  },
);
