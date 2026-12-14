import {
  BadGatewayException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createServer, IncomingMessage, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { EntityManager } from 'typeorm';
import { HolidayType } from '../holidays/domain/holiday';
import { AgendaApiAdapter } from './agenda-api.adapter';

interface Received {
  method: string;
  url: string;
  headers: IncomingMessage['headers'];
  body: Record<string, unknown> | null;
}

type Reply = { status: number; body?: unknown };

/** A throwaway agenda-api: records requests, answers from a queue. */
class FakeAgendaApi {
  received: Received[] = [];
  private replies = new Map<string, Reply[]>();
  private server: Server;
  url = '';

  reply(route: string, ...replies: Reply[]) {
    this.replies.set(route, [...(this.replies.get(route) ?? []), ...replies]);
  }

  async start() {
    this.server = createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
      req.on('end', () => {
        this.received.push({
          method: req.method ?? '',
          url: req.url ?? '',
          headers: req.headers,
          body: raw ? (JSON.parse(raw) as Record<string, unknown>) : null,
        });
        const route = `${req.method} ${(req.url ?? '').split('?')[0]}`;
        const queue = this.replies.get(route) ?? [];
        const next = queue.length > 1 ? queue.shift()! : queue[0];
        res.statusCode = next?.status ?? 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(next?.body ?? {}));
      });
    });
    await new Promise<void>((resolve) => this.server.listen(0, resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  stop() {
    return new Promise((resolve) => this.server.close(resolve));
  }

  calls(route: string) {
    return this.received.filter(
      (r) => `${r.method} ${r.url.split('?')[0]}` === route,
    );
  }
}

function managerWith(rows: {
  professional?: Record<string, unknown>;
  appointments?: Record<string, unknown>[];
}) {
  const manager = {
    findOne: jest.fn().mockResolvedValue({
      id: 'pro-1',
      firstName: 'Ana',
      lastName: 'Lima',
      agendaResourceId: null,
      ...rows.professional,
    }),
    find: jest.fn().mockResolvedValue(rows.appointments ?? []),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  return { manager, em: manager as unknown as EntityManager };
}

const BOOKING_KEY = (id: string) =>
  new RegExp(`^controlador_agendas:appointment:${id}:[0-9a-f-]{36}$`);

const slot = (id: string, hour: number) => ({
  appointmentId: id,
  professionalId: 'pro-1',
  start: new Date(Date.UTC(2026, 11, 7, hour)),
  end: new Date(Date.UTC(2026, 11, 7, hour + 1)),
});

describe('AgendaApiAdapter (against a fake agenda-api)', () => {
  let api: FakeAgendaApi;
  let adapter: AgendaApiAdapter;

  beforeEach(async () => {
    api = new FakeAgendaApi();
    await api.start();
    adapter = new AgendaApiAdapter({
      url: api.url,
      apiKey: 'ag_test_key',
      timeoutMs: 2000,
      retries: 2,
      retryDelayMs: 1,
    });
  });

  afterEach(() => api.stop());

  it('creates the professional resource once and books with an idempotency key', async () => {
    api.reply('POST /v1/resources', { status: 201, body: { id: 'res-9' } });
    api.reply('POST /v1/bookings', { status: 201, body: { id: 'bk-1' } });
    const { manager, em } = managerWith({});

    await adapter.reserve(em, 'clinic-a', [slot('apt-1', 13)]);

    const [resource] = api.calls('POST /v1/resources');
    expect(resource.headers['idempotency-key']).toBe(
      'controlador_agendas:professional:pro-1',
    );
    expect(resource.headers.authorization).toBe('Bearer ag_test_key');
    expect(resource.body).toMatchObject({ name: 'Ana Lima' });

    const [booking] = api.calls('POST /v1/bookings');
    expect(booking.headers['idempotency-key']).toMatch(BOOKING_KEY('apt-1'));
    expect(booking.body).toEqual({
      resource_id: 'res-9',
      starts_at: '2026-12-07T13:00:00.000Z',
      ends_at: '2026-12-07T14:00:00.000Z',
      external_ref: 'controlador_agendas:appointment:apt-1',
      metadata: { clinic_id: 'clinic-a' },
    });
    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'pro-1', clinicId: 'clinic-a' },
      { agendaResourceId: 'res-9' },
    );
    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'apt-1', clinicId: 'clinic-a' },
      { agendaBookingId: 'bk-1' },
    );
  });

  it('turns a 409 into a conflict and releases what the same call booked', async () => {
    api.reply(
      'POST /v1/bookings',
      { status: 201, body: { id: 'bk-1' } },
      { status: 409, body: { error: { code: 'overlap', message: 'taken' } } },
    );
    api.reply('POST /v1/bookings/bk-1/cancel', { status: 200 });
    const { em } = managerWith({ professional: { agendaResourceId: 'res-9' } });

    await expect(
      adapter.reserve(em, 'clinic-a', [slot('apt-1', 13), slot('apt-2', 14)]),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(api.calls('POST /v1/bookings/bk-1/cancel')).toHaveLength(1);
  });

  it('retries a 5xx with the same idempotency key, then succeeds', async () => {
    api.reply(
      'POST /v1/bookings',
      { status: 503 },
      { status: 201, body: { id: 'bk-1' } },
    );
    const { em } = managerWith({ professional: { agendaResourceId: 'res-9' } });

    await adapter.reserve(em, 'clinic-a', [slot('apt-1', 13)]);

    const attempts = api.calls('POST /v1/bookings');
    expect(attempts).toHaveLength(2);
    const [first, second] = attempts.map((a) => a.headers['idempotency-key']);
    expect(first).toMatch(BOOKING_KEY('apt-1'));
    expect(second).toBe(first);
  });

  it('answers 503 when the service stays down', async () => {
    api.reply('POST /v1/bookings', { status: 502 });
    const { em } = managerWith({ professional: { agendaResourceId: 'res-9' } });

    await expect(
      adapter.reserve(em, 'clinic-a', [slot('apt-1', 13)]),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(api.calls('POST /v1/bookings')).toHaveLength(3);
  });

  it('answers 503 when the service cannot be reached', async () => {
    await api.stop();
    const { em } = managerWith({ professional: { agendaResourceId: 'res-9' } });

    await expect(
      adapter.reserve(em, 'clinic-a', [slot('apt-1', 13)]),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await api.start();
  });

  it('does not hide a refused request behind a retry', async () => {
    api.reply('POST /v1/bookings', {
      status: 422,
      body: { error: { code: 'invalid', message: 'bad range' } },
    });
    const { em } = managerWith({ professional: { agendaResourceId: 'res-9' } });

    await expect(
      adapter.reserve(em, 'clinic-a', [slot('apt-1', 13)]),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(api.calls('POST /v1/bookings')).toHaveLength(1);
  });

  it('moves known bookings and puts them back if a later one is refused', async () => {
    api.reply(
      'PATCH /v1/bookings/bk-1',
      { status: 200 },
      { status: 200 }, // the undo
    );
    api.reply('PATCH /v1/bookings/bk-2', { status: 409 });
    const before = (id: string, bookingId: string, hour: number) => ({
      ...slot(id, hour),
      id,
      startTime: slot(id, hour).start,
      endTime: slot(id, hour).end,
      agendaBookingId: bookingId,
    });
    const { em } = managerWith({
      professional: { agendaResourceId: 'res-9' },
      appointments: [before('apt-1', 'bk-1', 9), before('apt-2', 'bk-2', 10)],
    });

    await expect(
      adapter.move(em, 'clinic-a', [slot('apt-1', 15), slot('apt-2', 16)]),
    ).rejects.toBeInstanceOf(ConflictException);

    const patches = api.calls('PATCH /v1/bookings/bk-1');
    expect(patches.map((p) => p.body?.starts_at)).toEqual([
      '2026-12-07T15:00:00.000Z',
      '2026-12-07T09:00:00.000Z',
    ]);
  });

  it('books an appointment made before the service was turned on when it moves', async () => {
    api.reply('POST /v1/bookings', { status: 201, body: { id: 'bk-7' } });
    const { manager, em } = managerWith({
      professional: { agendaResourceId: 'res-9' },
      appointments: [{ id: 'apt-1', agendaBookingId: null }],
    });

    await adapter.move(em, 'clinic-a', [slot('apt-1', 15)]);

    expect(api.calls('POST /v1/bookings')).toHaveLength(1);
    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'apt-1', clinicId: 'clinic-a' },
      { agendaBookingId: 'bk-7' },
    );
  });

  it('uses a new key when an appointment is booked again after a refusal', async () => {
    api.reply(
      'POST /v1/bookings',
      { status: 409 },
      { status: 201, body: { id: 'bk-8' } },
    );
    const { em } = managerWith({
      professional: { agendaResourceId: 'res-9' },
      appointments: [{ id: 'apt-1', agendaBookingId: null }],
    });

    await expect(
      adapter.move(em, 'clinic-a', [slot('apt-1', 15)]),
    ).rejects.toBeInstanceOf(ConflictException);
    await adapter.move(em, 'clinic-a', [slot('apt-1', 16)]);

    const [refused, accepted] = api
      .calls('POST /v1/bookings')
      .map((c) => c.headers['idempotency-key']);
    expect(refused).toMatch(BOOKING_KEY('apt-1'));
    expect(accepted).toMatch(BOOKING_KEY('apt-1'));
    expect(accepted).not.toBe(refused);
  });

  it('cancels only booked appointments, accepts one already gone and forgets the booking', async () => {
    api.reply('POST /v1/bookings/bk-1/cancel', { status: 404 });
    const { manager, em } = managerWith({
      appointments: [
        { id: 'apt-1', clinicId: 'clinic-a', agendaBookingId: 'bk-1' },
        { id: 'apt-2', clinicId: 'clinic-a', agendaBookingId: null },
      ],
    });

    await adapter.release(em, 'clinic-a', ['apt-1', 'apt-2']);

    const [cancel] = api.calls('POST /v1/bookings/bk-1/cancel');
    expect(cancel.headers['idempotency-key']).toBe(
      'controlador_agendas:booking:bk-1:cancel',
    );
    expect(api.received).toHaveLength(1);
    // Only while the appointment still holds that booking and is cancelled.
    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      {
        id: 'apt-1',
        clinicId: 'clinic-a',
        agendaBookingId: 'bk-1',
        status: 'cancelled',
      },
      { agendaBookingId: null },
    );
  });

  it('never throws after the commit: a release the service refuses waits for the sweep', async () => {
    api.reply('POST /v1/bookings/bk-1/cancel', { status: 503 });
    const { manager, em } = managerWith({
      appointments: [
        { id: 'apt-1', clinicId: 'clinic-a', agendaBookingId: 'bk-1' },
      ],
    });

    await expect(
      adapter.release(em, 'clinic-a', ['apt-1']),
    ).resolves.toBeUndefined();
    expect(api.calls('POST /v1/bookings/bk-1/cancel')).toHaveLength(3);
    expect(manager.update).not.toHaveBeenCalled();
  });

  it('sweeps every cancelled appointment still holding a booking, page by page', async () => {
    api.reply('POST /v1/bookings/bk-1/cancel', { status: 200 });
    api.reply('POST /v1/bookings/bk-2/cancel', { status: 503 });
    api.reply('POST /v1/bookings/bk-3/cancel', { status: 200 });
    const firstPage = Array.from({ length: 100 }, (_, i) => ({
      id: `apt-${String(i).padStart(3, '0')}`,
      clinicId: 'clinic-a',
      agendaBookingId: i === 0 ? 'bk-1' : i === 1 ? 'bk-2' : null,
    }));
    const { manager, em } = managerWith({});
    manager.find
      .mockResolvedValueOnce(firstPage)
      .mockResolvedValueOnce([
        { id: 'apt-100', clinicId: 'clinic-b', agendaBookingId: 'bk-3' },
      ]);

    await expect(adapter.sweepReleases(em)).resolves.toBe(2);

    // bk-2 failed: left as it is for the next sweep.
    expect(manager.update).toHaveBeenCalledTimes(2);
    expect(manager.find).toHaveBeenCalledTimes(2);
    const secondQuery = manager.find.mock.calls[1] as [
      unknown,
      { where: { id: unknown } },
    ];
    expect(JSON.stringify(secondQuery[1].where.id)).toContain('apt-099');
  });

  it('reads national holidays per year and keeps only the range', async () => {
    api.reply('GET /v1/holidays', {
      status: 200,
      body: {
        data: [
          { date: '2026-12-25', name: 'Natal', type: 'national' },
          { date: '2027-01-01', name: 'Confraternização', type: 'national' },
          { date: '2027-02-08', name: 'Carnaval', type: 'optional' },
        ],
      },
    });

    const days = await adapter.nationalHolidays('2026-12-20', '2027-01-31');

    expect(api.received.map((r) => r.url)).toEqual([
      '/v1/holidays?year=2026',
      '/v1/holidays?year=2027',
    ]);
    expect(days).toContainEqual({
      date: '2026-12-25',
      name: 'Natal',
      type: HolidayType.NATIONAL,
    });
    expect(days.some((d) => d.date === '2027-02-08')).toBe(false);
  });

  it('reuses a year of holidays until the cache expires', async () => {
    let now = 0;
    adapter = new AgendaApiAdapter({
      url: api.url,
      apiKey: 'ag_test_key',
      timeoutMs: 2000,
      retries: 0,
      holidayCacheMs: 1000,
      now: () => now,
    });
    api.reply('GET /v1/holidays', {
      status: 200,
      body: { data: [{ date: '2026-12-25', name: 'Natal', type: 'national' }] },
    });

    await adapter.nationalHolidays('2026-12-01', '2026-12-31');
    await adapter.nationalHolidays('2026-12-01', '2026-12-31');
    expect(api.calls('GET /v1/holidays')).toHaveLength(1);

    now = 1001;
    await adapter.nationalHolidays('2026-12-01', '2026-12-31');
    expect(api.calls('GET /v1/holidays')).toHaveLength(2);
  });

  it('keeps the agenda open when the holiday lookup fails', async () => {
    let now = 0;
    adapter = new AgendaApiAdapter({
      url: api.url,
      apiKey: 'ag_test_key',
      timeoutMs: 2000,
      retries: 0,
      retryDelayMs: 1,
      holidayCacheMs: 1000,
      now: () => now,
    });
    api.reply(
      'GET /v1/holidays',
      { status: 503 },
      {
        status: 200,
        body: {
          data: [{ date: '2026-11-20', name: 'Do serviço', type: 'national' }],
        },
      },
      { status: 503 },
    );

    // Nothing cached for 2027 yet: the computed national calendar is used.
    const computed = await adapter.nationalHolidays('2027-12-25', '2027-12-25');
    expect(computed.map((d) => d.name)).toEqual(['Natal']);

    // A year seen before keeps its last list after the cache expires.
    const fresh = await adapter.nationalHolidays('2026-11-20', '2026-11-20');
    now = 5000;
    const stale = await adapter.nationalHolidays('2026-11-20', '2026-11-20');
    expect(stale).toEqual(fresh);
    expect(stale.map((d) => d.name)).toEqual(['Do serviço']);
  });
  describe('orphan sweep', () => {
    const NOW = Date.UTC(2026, 11, 9, 12);
    const ID = (n: number) =>
      `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const old = new Date(NOW - 60 * 60 * 1000).toISOString();
    const booking = (id: string, ref: string | null, createdAt = old) => ({
      id,
      status: 'confirmed',
      external_ref: ref,
      created_at: createdAt,
    });

    beforeEach(() => {
      adapter = new AgendaApiAdapter({
        url: api.url,
        apiKey: 'ag_test_key',
        timeoutMs: 2000,
        retries: 0,
        retryDelayMs: 1,
        now: () => NOW,
        orphanGraceMs: 10 * 60 * 1000,
      });
    });

    it('cancels only old bookings of ours that no appointment holds, page by page', async () => {
      api.reply(
        'GET /v1/bookings',
        {
          status: 200,
          body: {
            data: [
              // Held by its appointment: kept.
              booking('bk-held', `controlador_agendas:appointment:${ID(1)}`),
              // Appointment gone: orphan.
              booking('bk-gone', `controlador_agendas:appointment:${ID(2)}`),
              // Too young: may still be inside its transaction.
              booking(
                'bk-young',
                `controlador_agendas:appointment:${ID(3)}`,
                new Date(NOW - 60 * 1000).toISOString(),
              ),
              // Not booked by this system.
              booking('bk-other', 'torque:bay-booking:42'),
              booking('bk-none', null),
            ],
            next_cursor: 'page-2',
          },
        },
        {
          status: 200,
          body: {
            // The appointment holds another booking now: orphan.
            data: [
              booking('bk-stale', `controlador_agendas:appointment:${ID(4)}`),
            ],
            next_cursor: null,
          },
        },
      );
      api.reply('POST /v1/bookings/bk-gone/cancel', { status: 200 });
      api.reply('POST /v1/bookings/bk-stale/cancel', { status: 200 });

      const appointments: Record<string, Record<string, unknown>> = {
        [ID(1)]: { id: ID(1), agendaBookingId: 'bk-held' },
        [ID(4)]: { id: ID(4), agendaBookingId: 'bk-new' },
      };
      const { manager, em } = managerWith({});
      manager.find.mockResolvedValueOnce([
        { id: 'pro-1', clinicId: 'clinic-a', agendaResourceId: 'res-1' },
      ]);
      manager.findOne.mockImplementation(
        (
          _entity: unknown,
          options: { where: { id: string; clinicId: string } },
        ) =>
          Promise.resolve(
            options.where.clinicId === 'clinic-a'
              ? (appointments[options.where.id] ?? null)
              : null,
          ),
      );

      await expect(adapter.sweepOrphans(em)).resolves.toBe(2);

      const listed = api
        .calls('GET /v1/bookings')
        .map((r) => new URL(r.url, api.url).searchParams);
      expect(listed).toHaveLength(2);
      expect(listed[0].get('resource')).toBe('res-1');
      expect(listed[0].get('status')).toBe('confirmed');
      expect(listed[0].get('from')).toBe(new Date(NOW).toISOString());
      expect(listed[1].get('cursor')).toBe('page-2');
      const cancelled = api.received
        .filter((r) => r.url.endsWith('/cancel'))
        .map((r) => r.url);
      expect(cancelled).toEqual([
        '/v1/bookings/bk-gone/cancel',
        '/v1/bookings/bk-stale/cancel',
      ]);
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('goes on with the next resource when one listing fails', async () => {
      api.reply(
        'GET /v1/bookings',
        { status: 503 },
        {
          status: 200,
          body: {
            data: [
              booking('bk-gone', `controlador_agendas:appointment:${ID(2)}`),
            ],
            next_cursor: null,
          },
        },
      );
      api.reply('POST /v1/bookings/bk-gone/cancel', { status: 404 });
      const { manager, em } = managerWith({});
      manager.find.mockResolvedValueOnce([
        { id: 'pro-1', clinicId: 'clinic-a', agendaResourceId: 'res-1' },
        { id: 'pro-2', clinicId: 'clinic-a', agendaResourceId: 'res-2' },
      ]);
      manager.findOne.mockResolvedValue(null);

      await expect(adapter.sweepOrphans(em)).resolves.toBe(1);
    });
  });
});
