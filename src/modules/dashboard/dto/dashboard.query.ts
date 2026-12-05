import { IsOptional } from 'class-validator';
import { IsCalendarDate } from '../../holidays/dto/date-only.validator';

export class DashboardQuery {
  /** Clinic-local day (YYYY-MM-DD). Defaults to today in the clinic's zone. */
  @IsOptional()
  @IsCalendarDate()
  date?: string;
}
