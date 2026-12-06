import type { EntityManager } from 'typeorm';
import type { SchedulingDriverName } from '../../config/env.validation';
import type { CalendarDate } from '../holidays/domain/calendar-date';
import type { Holiday } from '../holidays/domain/holiday';

/** Nest injection token for the {@link SchedulingPort}. */
export const SCHEDULING_PORT = Symbol('SCHEDULING_PORT');

/** One appointment's place in a professional's agenda. */
export interface AgendaSlot {
  appointmentId: string;
  professionalId: string;
  start: Date;
  end: Date;
}

/**
 * Where the agenda is kept beyond this database. The clinic's own rules
 * (working hours, time off, closed days, capacity, rooms) are always checked
 * here first, under the professional's agenda lock; the port is then told
 * about the change, inside the same transaction, and may refuse it.
 *
 * - `local`: this database is the whole agenda; every call but the holiday
 *   lookup is a no-op.
 * - `agenda-api`: the shared agenda service confirms each change and becomes
 *   the judge of overlaps across every system that books the same people.
 *
 * Errors are Nest HTTP exceptions (409 when the slot is taken, 503 when the
 * service cannot be reached), so the transaction rolls back and the user
 * sees the reason.
 */
export interface SchedulingPort {
  readonly driver: SchedulingDriverName;

  /** National holidays and optional days (pontos facultativos) in [from, to]. */
  nationalHolidays(from: CalendarDate, to: CalendarDate): Promise<Holiday[]>;

  /** New appointments, after they are saved (their ids are the idempotency keys). */
  reserve(
    manager: EntityManager,
    clinicId: string,
    slots: AgendaSlot[],
  ): Promise<void>;

  /** Moved appointments, before their new times are written locally. */
  move(
    manager: EntityManager,
    clinicId: string,
    slots: AgendaSlot[],
  ): Promise<void>;

  /** Appointments that no longer hold a place (cancelled). */
  release(
    manager: EntityManager,
    clinicId: string,
    appointmentIds: string[],
  ): Promise<void>;
}
