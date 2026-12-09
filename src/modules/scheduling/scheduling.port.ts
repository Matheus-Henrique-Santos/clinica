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
 * about new and moved appointments inside the same transaction, and may
 * refuse them. Cancellations reach it only after the commit.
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

  /**
   * Cancelled appointments, called only AFTER the cancellation is committed
   * (with a manager outside that transaction), so a rollback never frees a
   * slot that is still taken here. Never throws: what cannot be released now
   * keeps its booking id and is picked up by {@link sweepReleases}.
   */
  release(
    manager: EntityManager,
    clinicId: string,
    appointmentIds: string[],
  ): Promise<void>;

  /**
   * Releases every cancelled appointment that still holds a booking in the
   * shared agenda (a release that failed after the commit). Idempotent;
   * returns how many were released.
   */
  sweepReleases(manager: EntityManager): Promise<number>;

  /**
   * Cancels, in the shared agenda, future bookings this clinic created that no
   * appointment here holds any more (a local rollback whose compensation also
   * failed, a crash between both commits). Idempotent; returns how many were
   * cancelled.
   */
  sweepOrphans(manager: EntityManager): Promise<number>;
}
