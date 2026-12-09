import { Injectable } from '@nestjs/common';
import { SchedulingDriverName } from '../../config/env.validation';
import type { CalendarDate } from '../holidays/domain/calendar-date';
import type { Holiday } from '../holidays/domain/holiday';
import { nationalHolidaysBetween } from '../holidays/domain/national-holidays';
import type { SchedulingPort } from './scheduling.port';

/**
 * Default driver: the agenda lives only in this database, guarded by the
 * per-professional advisory lock, and national holidays are computed here.
 */
@Injectable()
export class LocalSchedulingAdapter implements SchedulingPort {
  readonly driver = SchedulingDriverName.Local;

  nationalHolidays(from: CalendarDate, to: CalendarDate): Promise<Holiday[]> {
    return Promise.resolve(nationalHolidaysBetween(from, to));
  }

  reserve(): Promise<void> {
    return Promise.resolve();
  }

  move(): Promise<void> {
    return Promise.resolve();
  }

  release(): Promise<void> {
    return Promise.resolve();
  }

  sweepReleases(): Promise<number> {
    return Promise.resolve(0);
  }

  sweepOrphans(): Promise<number> {
    return Promise.resolve(0);
  }
}
