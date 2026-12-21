import { PatientNotices } from '../src/modules/notifications/services/patient-notices.service';
import { createServer, IncomingMessage, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DataSource } from 'typeorm';
import { AgendaApiAdapter } from '../src/modules/scheduling/agenda-api.adapter';
import { AgendaReleaseSweeper } from '../src/modules/scheduling/agenda-release.sweeper';
import { SCHEDULING_PORT } from '../src/modules/scheduling/scheduling.port';
import { signAgendaWebhook } from '../src/modules/scheduling/webhook-signature';
import { createTestApp, signUp, TestApp } from './support/test-app';

const WEBHOOK_SECRET = 'whsec_e2e_agenda_0123456789';
process.env.AGENDA_WEBHOOK_SECRET = WEBHOOK_SECRET;

interface Received {
  route: string;
  key?: string;
  body: Record<string, unknown> | null;
}

/**
 * The agenda port with the agenda-api driver, against a throwaway HTTP
 * server playing the shared agenda service: bookings are confirmed there,
 * a refusal rolls the local booking back, and a signed cancellation sent
 * back by the service cancels the appointment once.
 */
describe('Agenda service driver (e2e)', () => {
  let t: TestApp;
  let server: Server;
  let owner: string;
  let clinic: string;
  let professional: string;
  const received: Received[] = [];
  let refuseNextBooking = false;
  let failCancels = false;
  let bookings = 0;

  const auth = () => ({ Authorization: `Bearer ${owner}` });

  beforeAll(async () => {
    server = createServer((req: IncomingMessage, res) => {
      let raw = '';
      req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
      req.on('end', () => {
        const route = `${req.method} ${(req.url ?? '').split('?')[0]}`;
        received.push({
          route,
          key: req.headers['idempotency-key'] as string | undefined,
          body: raw ? (JSON.parse(raw) as Record<string, unknown>) : null,
        });
        res.setHeader('Content-Type', 'application/json');
        if (route === 'POST /v1/resources') {
          res.statusCode = 201;
          return res.end(JSON.stringify({ id: 'res-1' }));
        }
        if (route === 'POST /v1/bookings') {
          if (refuseNextBooking) {
            refuseNextBooking = false;
            res.statusCode = 409;
            return res.end(
              JSON.stringify({ error: { code: 'overlap', message: 'taken' } }),
            );
          }
          res.statusCode = 201;
          return res.end(JSON.stringify({ id: `bk-${++bookings}` }));
        }
        if (failCancels && route.endsWith('/cancel')) {
          res.statusCode = 503;
          return res.end('{}');
        }
        res.statusCode = 200;
        res.end('{}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    t = await createTestApp({
      override: (builder) =>
        builder.overrideProvider(SCHEDULING_PORT).useValue(
          new AgendaApiAdapter({
            url,
            apiKey: 'ag_e2e',
            timeoutMs: 2000,
            retries: 1,
            retryDelayMs: 1,
          }),
        ),
    });
    owner = (await signUp(t, 'Agenda')).token;
    clinic = (
      (
        await t
          .http()
          .post('/clinics')
          .set(auth())
          .send({ name: 'Clínica Agenda Compartilhada' })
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
            firstName: 'Clara',
            lastName: 'Souza',
            specialty: 'Fisioterapia',
            email: `clara.${clinic}@example.test`,
            workDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
            workStartTime: '08:00',
            workEndTime: '12:00',
          })
          .expect(201)
      ).body as { id: string }
    ).id;
  });

  afterAll(async () => {
    await t?.close();
    await new Promise((resolve) => server.close(resolve));
  });

  const book = (start: string, end: string) =>
    t
      .http()
      .post(`/clinics/${clinic}/appointments`)
      .set(auth())
      .send({ professionalId: professional, startTime: start, endTime: end });

  let appointmentId: string;

  it('confirms the booking in the shared agenda keyed by the appointment', async () => {
    // Monday 01/03/2027, 09:00 in São Paulo.
    const created = await book(
      '2027-03-01T12:00:00.000Z',
      '2027-03-01T13:00:00.000Z',
    ).expect(201);
    appointmentId = (created.body as { id: string }).id;

    const booking = received.find((r) => r.route === 'POST /v1/bookings');
    expect(booking).toMatchObject({
      key: expect.stringMatching(
        new RegExp(
          `^controlador_agendas:appointment:${appointmentId}:[0-9a-f-]{36}$`,
        ),
      ) as unknown,
      body: {
        resource_id: 'res-1',
        starts_at: '2027-03-01T12:00:00.000Z',
        external_ref: `controlador_agendas:appointment:${appointmentId}`,
      },
    });

    const stored: unknown = await t.app
      .get(DataSource)
      .query(`SELECT "agendaBookingId" FROM appointments WHERE id = $1`, [
        appointmentId,
      ]);
    expect(stored).toEqual([{ agendaBookingId: 'bk-1' }]);
  });

  it('answers 409 and keeps nothing when the service refuses the slot', async () => {
    refuseNextBooking = true;

    await book('2027-03-02T12:00:00.000Z', '2027-03-02T13:00:00.000Z').expect(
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

  it('refuses a webhook without a valid signature', async () => {
    const body = JSON.stringify({
      type: 'booking.cancelled',
      data: { id: 'bk-1' },
    });
    await t
      .http()
      .post('/integrations/agenda/webhook')
      .set('Content-Type', 'application/json')
      .set(
        'X-Agenda-Signature',
        `t=${Math.floor(Date.now() / 1000)},v1=${'0'.repeat(64)}`,
      )
      .send(body)
      .expect(401);
  });

  it('cancels the appointment once when the service reports a cancellation', async () => {
    const body = JSON.stringify({
      type: 'booking.cancelled',
      data: { id: 'bk-1' },
    });
    const deliver = () =>
      t
        .http()
        .post('/integrations/agenda/webhook')
        .set('Content-Type', 'application/json')
        .set(
          'X-Agenda-Signature',
          signAgendaWebhook(
            body,
            WEBHOOK_SECRET,
            Math.floor(Date.now() / 1000),
          ),
        )
        .send(body)
        .expect(204);

    const told = jest.spyOn(t.app.get(PatientNotices), 'cancelled');
    await deliver();
    await deliver();
    // Once, although the service delivers the event twice.
    expect(told).toHaveBeenCalledTimes(1);
    expect(told).toHaveBeenCalledWith(
      expect.objectContaining({ id: appointmentId }),
    );

    const appointment = await t
      .http()
      .get(`/clinics/${clinic}/appointments/${appointmentId}`)
      .set(auth())
      .expect(200);
    expect((appointment.body as { status: string }).status).toBe('cancelled');
  });

  const bookingOf = async (
    id: string,
  ): Promise<{ agendaBookingId: string | null; status: string }> => {
    const rows: { agendaBookingId: string | null; status: string }[] =
      await t.app
        .get(DataSource)
        .query(
          `SELECT "agendaBookingId", status FROM appointments WHERE id = $1`,
          [id],
        );
    return rows[0];
  };

  const signed = (payload: unknown) => {
    const body = JSON.stringify(payload);
    return t
      .http()
      .post('/integrations/agenda/webhook')
      .set('Content-Type', 'application/json')
      .set(
        'X-Agenda-Signature',
        signAgendaWebhook(body, WEBHOOK_SECRET, Math.floor(Date.now() / 1000)),
      )
      .send(body);
  };

  it('forgets the booking once the service reported its cancellation', async () => {
    expect(await bookingOf(appointmentId)).toEqual({
      agendaBookingId: null,
      status: 'cancelled',
    });
  });

  it('ignores a cancellation that names another clinic', async () => {
    const created = await book(
      '2027-03-04T12:00:00.000Z',
      '2027-03-04T13:00:00.000Z',
    ).expect(201);
    const id = (created.body as { id: string }).id;
    const { agendaBookingId } = await bookingOf(id);

    await signed({
      type: 'booking.cancelled',
      data: { id: agendaBookingId, metadata: { clinic_id: 'another-clinic' } },
    }).expect(204);

    expect(await bookingOf(id)).toEqual({ agendaBookingId, status: 'pending' });
  });

  it('cancels here even with the service down, and the sweep releases it there later', async () => {
    const created = await book(
      '2027-03-03T12:00:00.000Z',
      '2027-03-03T13:00:00.000Z',
    ).expect(201);
    const id = (created.body as { id: string }).id;
    const { agendaBookingId } = await bookingOf(id);
    const cancelRoute = `POST /v1/bookings/${agendaBookingId}/cancel`;

    failCancels = true;
    await t
      .http()
      .delete(`/clinics/${clinic}/appointments/${id}`)
      .set(auth())
      .expect(200);
    // Committed here; the booking is still held there, so its id stays.
    expect(await bookingOf(id)).toEqual({
      agendaBookingId,
      status: 'cancelled',
    });
    expect(
      received.filter((r) => r.route === cancelRoute).length,
    ).toBeGreaterThan(0);

    failCancels = false;
    const sweeper = t.app.get(AgendaReleaseSweeper);
    expect(await sweeper.sweep()).toBe(1);
    expect(await bookingOf(id)).toEqual({
      agendaBookingId: null,
      status: 'cancelled',
    });

    const calls = received.filter((r) => r.route === cancelRoute).length;
    expect(await sweeper.sweep()).toBe(0);
    expect(received.filter((r) => r.route === cancelRoute)).toHaveLength(calls);
  });
});
