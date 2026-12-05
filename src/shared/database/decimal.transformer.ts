import type { ValueTransformer } from 'typeorm';

/**
 * PostgreSQL `numeric`/`decimal` columns come back from the driver as
 * strings (to keep precision). Money here fits a double comfortably
 * (precision 10, scale 2), so read it as a number: otherwise `sum + value`
 * concatenates text.
 */
export const decimalToNumber: ValueTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | number | null): number | null =>
    value === null || value === undefined ? null : Number(value),
};
