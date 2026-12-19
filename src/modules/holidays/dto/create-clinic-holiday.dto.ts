import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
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
  @IsOptional()
  @IsCalendarDate()
  endDate?: string;

  @IsOptional()
  @IsBoolean()
  recurringYearly?: boolean;
}
