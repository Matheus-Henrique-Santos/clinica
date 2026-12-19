import { QueryFailedError } from 'typeorm';

/** The database refused a repeated value that a check just before let through. */
export const isUniqueViolation = (error: unknown): boolean =>
  error instanceof QueryFailedError &&
  (error.driverError as { code?: string }).code === '23505';
