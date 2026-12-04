import { calendarDate, CalendarDate } from './calendar-date';

export const MIN_SUPPORTED_YEAR = 1900;
export const MAX_SUPPORTED_YEAR = 2199;

/**
 * Western (Gregorian) Easter Sunday — anonymous Gregorian algorithm
 * (Meeus/Jones/Butcher). Pure integer arithmetic, no lookup table, so the
 * movable holidays never depend on a third-party calendar API.
 */
export function easterSunday(year: number): CalendarDate {
  if (
    !Number.isInteger(year) ||
    year < MIN_SUPPORTED_YEAR ||
    year > MAX_SUPPORTED_YEAR
  ) {
    throw new RangeError(
      `Ano fora do intervalo suportado (${MIN_SUPPORTED_YEAR}–${MAX_SUPPORTED_YEAR}): ${year}`,
    );
  }

  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;

  return calendarDate(year, month, day);
}
