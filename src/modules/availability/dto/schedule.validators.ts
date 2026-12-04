import { isISO8601, ValidateBy, ValidationOptions } from 'class-validator';
import { isTimeOfDay, minutesOfDay } from '../domain/time-of-day';
import { WEEKDAY_NAMES, WeekdayName } from '../domain/weekly-schedule';

export function isWorkSchedule(value: unknown): boolean {
  if (value === null) {
    return true;
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  return Object.entries(value as Record<string, unknown>).every(
    ([day, hours]) => {
      if (!WEEKDAY_NAMES.includes(day as WeekdayName)) {
        return false;
      }
      const { start, end } = (hours ?? {}) as Record<string, unknown>;
      return (
        isTimeOfDay(start) &&
        isTimeOfDay(end) &&
        minutesOfDay(end) > minutesOfDay(start)
      );
    },
  );
}

/** `{ monday: { start: 'HH:MM', end: 'HH:MM' } }` with end after start. */
export function IsWorkSchedule(options?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'isWorkSchedule',
      validator: {
        validate: isWorkSchedule,
        defaultMessage: () =>
          '$property deve mapear dias da semana (monday…sunday) para { start, end } em HH:MM, com fim após o início',
      },
    },
    options,
  );
}

export function IsTimeOfDay(options?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'isTimeOfDay',
      validator: {
        validate: isTimeOfDay,
        defaultMessage: () => '$property deve estar no formato HH:MM (24h)',
      },
    },
    options,
  );
}

/** Compares against a sibling start field when both are present. */
export function IsAfterTimeOf(property: string, options?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'isAfterTimeOf',
      constraints: [property],
      validator: {
        validate: (value: unknown, args) => {
          const start = (args?.object as Record<string, unknown>)[property];
          if (!isTimeOfDay(start) || !isTimeOfDay(value)) {
            return true;
          }
          return minutesOfDay(value) > minutesOfDay(start);
        },
        defaultMessage: () => `$property deve ser após ${property}`,
      },
    },
    options,
  );
}

const EXPLICIT_OFFSET = /T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

/**
 * A date-time with an explicit offset (`Z` or `±HH:MM`). Date-only or
 * offset-less values would be read in the server's time zone, so a
 * vacation typed as "2027-01-20" could end the day before in São Paulo.
 */
export function IsInstant(options?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'isInstant',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' &&
          isISO8601(value, { strict: true }) &&
          EXPLICIT_OFFSET.test(value),
        defaultMessage: () =>
          '$property deve ser data e hora ISO 8601 com fuso (ex.: 2027-01-20T09:00:00-03:00)',
      },
    },
    options,
  );
}
