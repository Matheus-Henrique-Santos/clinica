import {
  BadGatewayException,
  ConflictException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { In, IsNull, MoreThan, Not } from 'typeorm';
import { SchedulingDriverName } from '../../config/env.validation';
import {
  Appointment,
  AppointmentStatus,
} from '../appointments/entities/appointment.entity';
import {
  CalendarDate,
  parseCalendarDate,
} from '../holidays/domain/calendar-date';
import { Holiday, HolidayType } from '../holidays/domain/holiday';
import { nationalHolidays as computedNationalHolidays } from '../holidays/domain/national-holidays';
import { Professional } from '../professionals/entities/professional.entity';
import type { AgendaSlot, SchedulingPort } from './scheduling.port';

export interface AgendaApiOptions {
  url: string;
  apiKey: string;
  timeoutMs: number;
  /** Extra attempts after a 5xx or a network failure. */
  retries?: number;
  retryDelayMs?: number;
  /** How long a year's holiday list is reused before asking again. */
  holidayCacheMs?: number;
  /**
   * A booking younger than this is never taken for an orphan: its appointment
   * may still be inside the transaction that is about to commit it.
   */
  orphanGraceMs?: number;
  fetch?: typeof fetch;
  now?: () => number;
}

const HOLIDAY_CACHE_MS = 12 * 60 * 60 * 1000;
const SWEEP_PAGE = 100;
const ORPHAN_GRACE_MS = 10 * 60 * 1000;
const OWN_BOOKING =
  /^controlador_agendas:appointment:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

type Method = 'GET' | 'POST' | 'PATCH';

/**
 * Driver for the shared agenda service (SCHEDULING_DRIVER=agenda-api).
 *
 * The service is the judge of overlaps: a booking it refuses (409) rolls the
 * local transaction back. Its ids are kept on the professional
 * (`agendaResourceId`) and the appointment (`agendaBookingId`).
 *
 * Contract (agenda-api v1, `Authorization: Bearer <key>`):
 * - POST  /v1/resources             {name, external_ref}                      → 201 {id}
 * - POST  /v1/bookings              {resource_id, starts_at, ends_at, external_ref, metadata} → 201 {id} | 409
 * - PATCH /v1/bookings/{id}         {resource_id, starts_at, ends_at}         → 200 | 404 | 409
 * - POST  /v1/bookings/{id}/cancel                                            → 200 | 404
 * - GET   /v1/holidays?year=YYYY    → 200 {data: [{date, name, type: national|optional}]}
 * POSTs carry an Idempotency-Key derived from our ids, so retrying after a
 * timeout never books twice; errors come as {error: {code, message}}.
 */
export class AgendaApiAdapter implements SchedulingPort {
  readonly driver = SchedulingDriverName.AgendaApi;
  private readonly logger = new Logger(AgendaApiAdapter.name);
  private readonly fetch: typeof fetch;
  private readonly holidaysByYear = new Map<
    number,
    { at: number; days: Holiday[] }
  >();

  constructor(private readonly options: AgendaApiOptions) {
    this.fetch =
      options.fetch ??
      ((input: string | URL | Request, init?: RequestInit) =>
        globalThis.fetch(input, init));
  }

  async nationalHolidays(
    from: CalendarDate,
    to: CalendarDate,
  ): Promise<Holiday[]> {
    const days: Holiday[] = [];
    const first = parseCalendarDate(from).year;
    const last = parseCalendarDate(to).year;
    for (let year = first; year <= last; year++) {
      for (const day of await this.holidaysOf(year)) {
        if (day.date >= from && day.date <= to) days.push(day);
      }
    }
    return days;
  }

  /**
   * A year's holidays, cached: every availability check and free-slot search
   * asks for them. If the service is unreachable the last list is kept, or
   * the national calendar computed here is used, so the agenda still opens.
   */
  private async holidaysOf(year: number): Promise<Holiday[]> {
    const now = (this.options.now ?? Date.now)();
    const cached = this.holidaysByYear.get(year);
    const ttl = this.options.holidayCacheMs ?? HOLIDAY_CACHE_MS;
    if (cached && now - cached.at < ttl) return cached.days;

    try {
      const body = await this.call('GET', `/v1/holidays?year=${year}`);
      const days = dataOf(body).map((entry): Holiday => ({
        date: typeof entry.date === 'string' ? entry.date : '',
        name: typeof entry.name === 'string' ? entry.name : '',
        type:
          entry.type === 'optional'
            ? HolidayType.OPTIONAL
            : HolidayType.NATIONAL,
      }));
      this.holidaysByYear.set(year, { at: now, days });
      return days;
    } catch (error) {
      if (!(error instanceof ServiceUnavailableException)) throw error;
      this.logger.warn(
        `Holidays of ${year} unavailable from agenda-api, using ${cached ? 'the cached list' : 'the computed national calendar'}`,
      );
      return cached?.days ?? computedNationalHolidays(year);
    }
  }

  async reserve(
    manager: EntityManager,
    clinicId: string,
    slots: AgendaSlot[],
  ): Promise<void> {
    const created: string[] = [];
    try {
      for (const slot of slots) {
        const bookingId = await this.createBooking(manager, clinicId, slot);
        created.push(bookingId);
        await manager.update(
          Appointment,
          { id: slot.appointmentId, clinicId },
          { agendaBookingId: bookingId },
        );
      }
    } catch (error) {
      // All or nothing, like the local transaction that is about to roll back.
      await this.cancelQuietly(created);
      throw error;
    }
  }

  async move(
    manager: EntityManager,
    clinicId: string,
    slots: AgendaSlot[],
  ): Promise<void> {
    const current = await manager.find(Appointment, {
      where: { clinicId, id: In(slots.map((s) => s.appointmentId)) },
      select: {
        id: true,
        professionalId: true,
        startTime: true,
        endTime: true,
        agendaBookingId: true,
      },
    });
    const byId = new Map(current.map((a) => [a.id, a]));
    const moved: AgendaSlot[] = [];
    const created: string[] = [];

    try {
      for (const slot of slots) {
        const before = byId.get(slot.appointmentId);
        if (!before?.agendaBookingId) {
          // Booked before the service was turned on: it joins it now.
          const bookingId = await this.createBooking(manager, clinicId, slot);
          created.push(bookingId);
          await manager.update(
            Appointment,
            { id: slot.appointmentId, clinicId },
            { agendaBookingId: bookingId },
          );
          continue;
        }
        await this.patchBooking(
          manager,
          clinicId,
          before.agendaBookingId,
          slot,
        );
        moved.push({
          appointmentId: before.agendaBookingId,
          professionalId: before.professionalId,
          start: before.startTime,
          end: before.endTime,
        });
      }
    } catch (error) {
      await this.cancelQuietly(created);
      for (const previous of moved) {
        try {
          await this.patchBooking(
            manager,
            clinicId,
            previous.appointmentId,
            previous,
          );
        } catch (undo) {
          this.logger.warn(
            `Could not put booking ${previous.appointmentId} back after a failed move: ${String(undo)}`,
          );
        }
      }
      throw error;
    }
  }

  async release(
    manager: EntityManager,
    clinicId: string,
    appointmentIds: string[],
  ): Promise<void> {
    if (appointmentIds.length === 0) return;
    try {
      const held = await manager.find(Appointment, {
        where: {
          clinicId,
          id: In(appointmentIds),
          status: AppointmentStatus.CANCELLED,
          agendaBookingId: Not(IsNull()),
        },
        select: { id: true, clinicId: true, agendaBookingId: true },
      });
      await this.releaseBookings(manager, held);
    } catch (error) {
      // The cancellation is already committed; the sweep retries it.
      this.logger.warn(
        `Could not release cancelled appointments now: ${String(error)}`,
      );
    }
  }

  async sweepReleases(manager: EntityManager): Promise<number> {
    let released = 0;
    let after = '';
    for (;;) {
      const page = await manager.find(Appointment, {
        where: {
          status: AppointmentStatus.CANCELLED,
          agendaBookingId: Not(IsNull()),
          ...(after ? { id: MoreThan(after) } : {}),
        },
        select: { id: true, clinicId: true, agendaBookingId: true },
        order: { id: 'ASC' },
        take: SWEEP_PAGE,
      });
      released += await this.releaseBookings(manager, page);
      if (page.length < SWEEP_PAGE) return released;
      after = page[page.length - 1].id;
    }
  }

  async sweepOrphans(manager: EntityManager): Promise<number> {
    const now = (this.options.now ?? Date.now)();
    const grace = this.options.orphanGraceMs ?? ORPHAN_GRACE_MS;
    const professionals = await manager.find(Professional, {
      where: { agendaResourceId: Not(IsNull()) },
      select: { id: true, clinicId: true, agendaResourceId: true },
    });
    let cancelled = 0;
    for (const professional of professionals) {
      try {
        cancelled += await this.sweepOrphansOf(
          manager,
          professional.clinicId,
          professional.agendaResourceId as string,
          now,
          grace,
        );
      } catch (error) {
        this.logger.warn(
          `Orphan sweep of resource ${professional.agendaResourceId} failed: ${String(error)}`,
        );
      }
    }
    return cancelled;
  }

  /** Future confirmed bookings of one resource, a page at a time. */
  private async sweepOrphansOf(
    manager: EntityManager,
    clinicId: string,
    resourceId: string,
    now: number,
    grace: number,
  ): Promise<number> {
    let cancelled = 0;
    let cursor: string | null = null;
    do {
      const query = new URLSearchParams({
        resource: resourceId,
        from: new Date(now).toISOString(),
        status: 'confirmed',
        limit: String(SWEEP_PAGE),
      });
      if (cursor) query.set('cursor', cursor);
      const body = await this.call('GET', `/v1/bookings?${query.toString()}`);
      for (const booking of dataOf(body)) {
        if (await this.isOrphan(manager, clinicId, booking, now, grace)) {
          await this.call(
            'POST',
            `/v1/bookings/${encodeURIComponent(String(booking.id))}/cancel`,
            undefined,
            `controlador_agendas:booking:${String(booking.id)}:cancel`,
            { notFoundIsOk: true },
          );
          this.logger.warn(
            `Cancelled orphan booking ${String(booking.id)} (${String(booking.external_ref)})`,
          );
          cancelled += 1;
        }
      }
      cursor = typeof body.next_cursor === 'string' ? body.next_cursor : null;
    } while (cursor);
    return cancelled;
  }

  /**
   * Ours (external_ref of an appointment), old enough, and no appointment of
   * this clinic holds it: the appointment is gone, or holds another booking
   * (or none, after its cancellation was released).
   */
  private async isOrphan(
    manager: EntityManager,
    clinicId: string,
    booking: Record<string, unknown>,
    now: number,
    grace: number,
  ): Promise<boolean> {
    const match =
      typeof booking.external_ref === 'string'
        ? OWN_BOOKING.exec(booking.external_ref)
        : null;
    if (!match || typeof booking.id !== 'string') return false;
    const createdAt = Date.parse(String(booking.created_at));
    if (!Number.isFinite(createdAt) || now - createdAt < grace) return false;

    const appointment = await manager.findOne(Appointment, {
      where: { id: match[1], clinicId },
      select: { id: true, agendaBookingId: true },
    });
    return appointment?.agendaBookingId !== booking.id;
  }

  /**
   * Cancels each booking in the service, then forgets its id (only if the
   * appointment still holds that same booking). A failure is logged and left
   * for the next sweep.
   */
  private async releaseBookings(
    manager: EntityManager,
    held: Pick<Appointment, 'id' | 'clinicId' | 'agendaBookingId'>[],
  ): Promise<number> {
    let released = 0;
    for (const appointment of held) {
      const bookingId = appointment.agendaBookingId;
      if (!bookingId) continue;
      try {
        await this.call(
          'POST',
          `/v1/bookings/${encodeURIComponent(bookingId)}/cancel`,
          undefined,
          `controlador_agendas:booking:${bookingId}:cancel`,
          { notFoundIsOk: true },
        );
        await manager.update(
          Appointment,
          {
            id: appointment.id,
            clinicId: appointment.clinicId,
            agendaBookingId: bookingId,
            status: AppointmentStatus.CANCELLED,
          },
          { agendaBookingId: null },
        );
        released += 1;
      } catch (error) {
        this.logger.warn(
          `Could not release booking ${bookingId} of appointment ${appointment.id}: ${String(error)}`,
        );
      }
    }
    return released;
  }

  private async createBooking(
    manager: EntityManager,
    clinicId: string,
    slot: AgendaSlot,
  ): Promise<string> {
    const resourceId = await this.resourceFor(
      manager,
      clinicId,
      slot.professionalId,
    );
    const body = await this.call(
      'POST',
      '/v1/bookings',
      {
        resource_id: resourceId,
        starts_at: slot.start.toISOString(),
        ends_at: slot.end.toISOString(),
        external_ref: `controlador_agendas:appointment:${slot.appointmentId}`,
        metadata: { clinic_id: clinicId },
      },
      // One key per attempt, shared by its retries: a later attempt for the
      // same appointment (a move retried after a 409, or after its booking was
      // cancelled by the compensation) must not get the stored answer of the
      // earlier one, nor be refused for reusing a key with another body.
      `controlador_agendas:appointment:${slot.appointmentId}:${randomUUID()}`,
    );
    return idOf(body);
  }

  private async patchBooking(
    manager: EntityManager,
    clinicId: string,
    bookingId: string,
    slot: Omit<AgendaSlot, 'appointmentId'>,
  ): Promise<void> {
    const resourceId = await this.resourceFor(
      manager,
      clinicId,
      slot.professionalId,
    );
    await this.call('PATCH', `/v1/bookings/${encodeURIComponent(bookingId)}`, {
      resource_id: resourceId,
      starts_at: slot.start.toISOString(),
      ends_at: slot.end.toISOString(),
    });
  }

  /** The professional's resource, created in the service on first use. */
  private async resourceFor(
    manager: EntityManager,
    clinicId: string,
    professionalId: string,
  ): Promise<string> {
    const professional = await manager.findOne(Professional, {
      where: { id: professionalId, clinicId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        agendaResourceId: true,
      },
    });
    if (!professional) {
      throw new ConflictException('Profissional não encontrado nesta clínica');
    }
    if (professional.agendaResourceId) {
      return professional.agendaResourceId;
    }

    // Same key every time: a retry or a rolled-back first attempt gets the
    // resource the service already created instead of a second one.
    const body = await this.call(
      'POST',
      '/v1/resources',
      {
        name: `${professional.firstName} ${professional.lastName}`.trim(),
        external_ref: `controlador_agendas:clinic:${clinicId}:professional:${professionalId}`,
      },
      `controlador_agendas:professional:${professionalId}`,
    );
    const resourceId = idOf(body);
    await manager.update(
      Professional,
      { id: professionalId, clinicId },
      { agendaResourceId: resourceId },
    );
    return resourceId;
  }

  private async cancelQuietly(bookingIds: string[]): Promise<void> {
    for (const id of bookingIds) {
      try {
        await this.call(
          'POST',
          `/v1/bookings/${encodeURIComponent(id)}/cancel`,
          undefined,
          `controlador_agendas:booking:${id}:cancel`,
          { notFoundIsOk: true },
        );
      } catch (error) {
        this.logger.warn(
          `Could not release booking ${id} after a local failure: ${String(error)}`,
        );
      }
    }
  }

  /**
   * One request with retries on 5xx and network failures. Only safe calls
   * are retried: GET, PATCH (same body, same result) and POSTs that carry
   * an Idempotency-Key.
   */
  private async call(
    method: Method,
    path: string,
    body?: unknown,
    idempotencyKey?: string,
    { notFoundIsOk = false }: { notFoundIsOk?: boolean } = {},
  ): Promise<Record<string, unknown>> {
    const retries =
      method === 'POST' && !idempotencyKey ? 0 : (this.options.retries ?? 2);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.options.apiKey}`,
      Accept: 'application/json',
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

    for (let attempt = 0; ; attempt++) {
      let response: Response;
      try {
        response = await this.fetch(
          `${this.options.url.replace(/\/+$/, '')}${path}`,
          {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(this.options.timeoutMs),
          },
        );
      } catch (error) {
        if (attempt < retries) {
          await this.pause(attempt);
          continue;
        }
        this.logger.warn(`${method} ${path} failed: ${String(error)}`);
        throw unavailable();
      }

      if (response.status >= 500 && attempt < retries) {
        await this.pause(attempt);
        continue;
      }
      if (response.ok) {
        return response.status === 204 ? {} : await json(response);
      }
      if (response.status === 404 && notFoundIsOk) {
        return {};
      }
      if (response.status === 409) {
        throw new ConflictException(
          'Horário indisponível: já reservado na agenda compartilhada',
        );
      }
      if (response.status >= 500) {
        throw unavailable();
      }
      const detail = errorMessage(await json(response));
      this.logger.warn(
        `${method} ${path} refused with ${response.status}: ${detail}`,
      );
      throw new BadGatewayException(
        'O serviço de agenda recusou a operação. Avise o suporte.',
      );
    }
  }

  private pause(attempt: number): Promise<void> {
    const delay = (this.options.retryDelayMs ?? 200) * 2 ** attempt;
    return new Promise((resolve) => setTimeout(resolve, delay));
  }
}

function unavailable() {
  return new ServiceUnavailableException(
    'Serviço de agenda indisponível. Tente de novo em instantes.',
  );
}

async function json(response: Response): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = await response.json();
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function idOf(body: Record<string, unknown>): string {
  const id = body.id;
  if (typeof id !== 'string' || id === '') {
    throw new BadGatewayException('Resposta inesperada do serviço de agenda');
  }
  return id;
}

function dataOf(body: Record<string, unknown>): Record<string, unknown>[] {
  return Array.isArray(body.data)
    ? body.data.filter(
        (entry): entry is Record<string, unknown> =>
          !!entry && typeof entry === 'object',
      )
    : [];
}

function errorMessage(body: Record<string, unknown>): string {
  const error = body.error as { message?: unknown } | undefined;
  return typeof error?.message === 'string' ? error.message : 'sem detalhes';
}
