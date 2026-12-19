import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';
import { MayBeOmitted } from '../../../shared/validation/optional';
import { Trim } from '../../../shared/validation/trim';
import {
  CLINIC_HOLIDAY_TYPES,
  type ClinicHolidayType,
} from '../entities/clinic-holiday.entity';
import { IsCalendarDate } from './date-only.validator';

export class CreateClinicHolidayDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsIn(CLINIC_HOLIDAY_TYPES)
  type: ClinicHolidayType;

  @IsCalendarDate()
  startDate: string;

  /** Last day, inclusive. Defaults to `startDate`. */
  @MayBeOmitted()
  @IsCalendarDate()
  endDate?: string;

  @MayBeOmitted()
  @IsBoolean()
  recurringYearly?: boolean;
}
