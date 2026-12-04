import { ValidateBy, ValidationOptions } from 'class-validator';
import { isCalendarDate } from '../domain/calendar-date';

/** A real calendar date written as `YYYY-MM-DD` (2026-02-30 is rejected). */
export function IsCalendarDate(options?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'isCalendarDate',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && isCalendarDate(value),
        defaultMessage: () => '$property deve ser uma data válida AAAA-MM-DD',
      },
    },
    options,
  );
}
