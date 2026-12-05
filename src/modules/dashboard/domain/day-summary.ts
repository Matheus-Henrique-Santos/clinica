import { AppointmentStatus } from '../../appointments/entities/appointment.entity';
import { addDays, CalendarDate } from '../../holidays/domain/calendar-date';

/** How the day's appointments split by outcome. */
export interface DayTotals {
  /** Everything still on the books today (cancelled and moved left out). */
  scheduled: number;
  pending: number;
  confirmed: number;
  completed: number;
  noShow: number;
  cancelled: number;
}

export interface StatusCount {
  status: AppointmentStatus;
  count: number;
}

/** Statuses that no longer occupy the slot. */
export const OFF_THE_BOOKS: readonly AppointmentStatus[] = [
  AppointmentStatus.CANCELLED,
  AppointmentStatus.RESCHEDULED,
];

export const NO_SHOWS: readonly AppointmentStatus[] = [
  AppointmentStatus.NO_SHOW,
  AppointmentStatus.NO_SHOW_WITHOUT_WARNING,
];

export function summarizeStatuses(rows: readonly StatusCount[]): DayTotals {
  const count = (...statuses: readonly AppointmentStatus[]) =>
    rows
      .filter((r) => statuses.includes(r.status))
      .reduce((sum, r) => sum + r.count, 0);

  const all = rows.reduce((sum, r) => sum + r.count, 0);
  return {
    scheduled: all - count(...OFF_THE_BOOKS),
    pending: count(AppointmentStatus.PENDING),
    confirmed: count(AppointmentStatus.CONFIRMED),
    completed: count(AppointmentStatus.COMPLETED),
    noShow: count(...NO_SHOWS),
    cancelled: count(AppointmentStatus.CANCELLED),
  };
}

export interface Attendance {
  attended: number;
  missed: number;
  /** Share of finished sessions the patient missed (0–1), null without data. */
  noShowRate: number | null;
}

/** Attendance over sessions that already have an outcome. */
export function attendance(rows: readonly StatusCount[]): Attendance {
  const totals = summarizeStatuses(rows);
  const finished = totals.completed + totals.noShow;
  return {
    attended: totals.completed,
    missed: totals.noShow,
    noShowRate:
      finished === 0
        ? null
        : Math.round((totals.noShow / finished) * 1000) / 1000,
  };
}

export interface DayCount {
  date: CalendarDate;
  count: number;
}

/** `days` consecutive dates from `from`, zero-filled where nothing is booked. */
export function dailyCounts(
  from: CalendarDate,
  days: number,
  dates: readonly CalendarDate[],
): DayCount[] {
  const tally = new Map<CalendarDate, number>();
  for (const date of dates) {
    tally.set(date, (tally.get(date) ?? 0) + 1);
  }
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(from, i);
    return { date, count: tally.get(date) ?? 0 };
  });
}
