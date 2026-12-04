import {
  addDays,
  CalendarDate,
  weekday,
} from '../../holidays/domain/calendar-date';
import { Interval, overlaps, peakConcurrency } from './slots';
import { DayWindow } from './weekly-schedule';
import { wallClock, zonedInstant } from './zoned-time';

export interface AvailabilityContext {
  timeZone: string;
  /** null = working hours were never configured (not enforced). */
  schedule: Map<number, DayWindow> | null;
  /** Closed days in the period, with the holiday/closure name. */
  closed: ReadonlyMap<CalendarDate, string>;
  timeOff: ReadonlyArray<Interval & { reason: string }>;
  /** Active appointments of the professional in the period. */
  busy: readonly Interval[];
  capacity: number;
}

export type BookingViolation =
  | { kind: 'closed'; date: CalendarDate; name: string }
  | { kind: 'outside-hours' }
  | { kind: 'time-off'; reason: string }
  | { kind: 'capacity'; booked: number; capacity: number };

/** Working windows (as instants) for every open day in [from, to]. */
export function workingWindows(
  context: AvailabilityContext,
  from: CalendarDate,
  to: CalendarDate,
): Interval[] {
  if (!context.schedule) {
    return [];
  }
  const windows: Interval[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const day = context.schedule.get(weekday(date));
    if (!day || context.closed.has(date)) {
      continue;
    }
    windows.push({
      start: zonedInstant(date, day.start, context.timeZone).getTime(),
      end: zonedInstant(date, day.end, context.timeZone).getTime(),
    });
  }
  return windows;
}

/** Local calendar days touched by a half-open interval. */
export function localDates(slot: Interval, timeZone: string): CalendarDate[] {
  const first = wallClock(new Date(slot.start), timeZone).date;
  const last = wallClock(new Date(slot.end - 1), timeZone).date;
  const dates: CalendarDate[] = [];
  for (let date = first; date <= last; date = addDays(date, 1)) {
    dates.push(date);
  }
  return dates;
}

/**
 * First rule a new or moved appointment breaks, or null when it fits.
 * Order matters for the message: a closed day beats "outside hours".
 */
export function bookingViolation(
  context: AvailabilityContext,
  slot: Interval,
): BookingViolation | null {
  const dates = localDates(slot, context.timeZone);

  for (const date of dates) {
    const name = context.closed.get(date);
    if (name !== undefined) {
      return { kind: 'closed', date, name };
    }
  }

  if (context.schedule) {
    const windows = workingWindows(context, dates[0], dates[0]);
    const fits = windows.some(
      (w) => slot.start >= w.start && slot.end <= w.end,
    );
    if (!fits) {
      return { kind: 'outside-hours' };
    }
  }

  const away = context.timeOff.find((t) => overlaps(t, slot));
  if (away) {
    return { kind: 'time-off', reason: away.reason };
  }

  const booked = peakConcurrency(context.busy, slot);
  if (booked >= context.capacity) {
    return { kind: 'capacity', booked, capacity: context.capacity };
  }

  return null;
}
