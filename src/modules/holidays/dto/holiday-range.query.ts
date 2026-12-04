import { IsCalendarDate } from './date-only.validator';

export class HolidayRangeQuery {
  @IsCalendarDate()
  from: string;

  @IsCalendarDate()
  to: string;
}
