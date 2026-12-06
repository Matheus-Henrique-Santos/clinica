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
