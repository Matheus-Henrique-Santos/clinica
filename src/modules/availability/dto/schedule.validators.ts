import { ValidateBy, ValidationOptions } from 'class-validator';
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
