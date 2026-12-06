/**
 * Every date the screens show goes through here, on the clinic's clock (its IANA
 * zone, sent by GET /auth/profile) rather than the browser's: a receptionist on a
 * laptop set to another zone still sees the appointment at the clinic's time.
 *
 * Two kinds of value:
 * - instants (ISO with offset, e.g. an appointment's startTime) → formatted in the clinic's zone;
 * - calendar dates ("YYYY-MM-DD", e.g. a slot's date) → formatted as that day, in no zone at all.
 */

export const DEFAULT_TIME_ZONE = 'America/Sao_Paulo';

let clinicZone = DEFAULT_TIME_ZONE;

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value === '') return false;
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Called once the profile arrives; anything unknown falls back to São Paulo. */
export function setClinicTimeZone(value: unknown): void {
  clinicZone = isTimeZone(value) ? value : DEFAULT_TIME_ZONE;
}

export function clinicTimeZone(): string {
  return clinicZone;
}

/** An instant on the clinic's clock (or on `timeZone`, when given). */
export function formatInstant(
  instant: string | Date,
  options: Intl.DateTimeFormatOptions,
  timeZone: string = clinicZone,
): string {
  return new Intl.DateTimeFormat('pt-BR', { ...options, timeZone }).format(new Date(instant));
}

/** "14:30" */
export function formatClock(instant: string | Date, timeZone?: string): string {
  return formatInstant(instant, { hour: '2-digit', minute: '2-digit' }, timeZone);
}

/** "05/12/2026, 14:30" */
export function formatDateTime(instant: string | Date, timeZone?: string): string {
  return formatInstant(instant, { dateStyle: 'short', timeStyle: 'short' }, timeZone);
}

/** A "YYYY-MM-DD" calendar date, the same day wherever the browser is. */
export function formatCalendarDate(date: string, options: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat('pt-BR', { ...options, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}

/*
 * Wall clock ↔ instant on the clinic's clock. The agenda and the appointment
 * form speak in the clinic's dates and times ("2026-12-07", "14:30"); the API
 * speaks in instants. Converting through the browser's own zone books 14:30 in
 * Manaus as 15:30 in São Paulo, so every conversion names the zone.
 */

const pad2 = (n: number) => String(n).padStart(2, '0');

function wallParts(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
}

/** Offset of `timeZone` from UTC at `instant`, in milliseconds (São Paulo → -3 h). */
function zoneOffset(instant: Date, timeZone: string): number {
  const p = wallParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** "YYYY-MM-DD" of an instant on the clinic's clock. */
export function clinicDate(instant: string | Date, timeZone: string = clinicZone): string {
  const p = wallParts(new Date(instant), timeZone);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** "HH:mm" (24 h) of an instant on the clinic's clock. */
export function clinicTime(instant: string | Date, timeZone: string = clinicZone): string {
  const p = wallParts(new Date(instant), timeZone);
  return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

/**
 * The instant at which the clinic's clock reads `date` `time`. On a
 * daylight-saving gap the wall time does not exist and the result is shifted
 * forward by the gap (02:30 → 03:30); on an overlap, the earlier of the two.
 */
export function clinicInstant(date: string, time: string, timeZone: string = clinicZone): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  let instant = wall - zoneOffset(new Date(wall), timeZone);
  const corrected = wall - zoneOffset(new Date(instant), timeZone);
  if (corrected !== instant) {
    // Crossed a transition: the second guess is right unless it lands in a gap.
    instant = clinicTime(new Date(corrected), timeZone) === time ? corrected : Math.max(instant, corrected);
  }
  return new Date(instant);
}

/** A "YYYY-MM-DD" calendar date moved by `days`. */
export function addCalendarDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const moved = new Date(Date.UTC(y, m - 1, d + days));
  return `${moved.getUTCFullYear()}-${pad2(moved.getUTCMonth() + 1)}-${pad2(moved.getUTCDate())}`;
}

/** Day of the week (0 = Sunday) of a "YYYY-MM-DD" calendar date. */
export function calendarWeekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
