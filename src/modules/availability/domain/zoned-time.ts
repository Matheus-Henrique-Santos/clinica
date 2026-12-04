import {
  calendarDate,
  CalendarDate,
  parseCalendarDate,
} from '../../holidays/domain/calendar-date';

/**
 * Conversions between instants and the clinic's wall clock. Uses the IANA
 * database shipped with Node (Intl), so states on UTC−4/−5 and any future
 * DST rule are handled without hard-coded offsets.
 */

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

export function isValidTimeZone(timeZone: unknown): timeZone is string {
  if (typeof timeZone !== 'string' || timeZone.length === 0) {
    return false;
  }
  try {
    formatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

interface WallClock {
  date: CalendarDate;
  minutes: number;
}

/** Date and minutes-since-midnight of `instant` as seen in `timeZone`. */
export function wallClock(instant: Date, timeZone: string): WallClock {
  const parts = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: calendarDate(+parts.year, +parts.month, +parts.day),
    minutes: +parts.hour * 60 + +parts.minute,
  };
}

/** Offset of `timeZone` from UTC at `instant`, in milliseconds. */
function offsetAt(instant: number, timeZone: string): number {
  const parts = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(new Date(instant))
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(
    +parts.year,
    +parts.month - 1,
    +parts.day,
    +parts.hour,
    +parts.minute,
    +parts.second,
  );
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/**
 * The instant at which the clock in `timeZone` shows `date` + `minutes`.
 * Minutes may exceed a day (1440 = next midnight).
 */
export function zonedInstant(
  date: CalendarDate,
  minutes: number,
  timeZone: string,
): Date {
  const { year, month, day } = parseCalendarDate(date);
  const guess = Date.UTC(year, month - 1, day, 0, minutes);
  const first = guess - offsetAt(guess, timeZone);
  // A second pass settles instants that straddle an offset change.
  return new Date(guess - offsetAt(first, timeZone));
}
