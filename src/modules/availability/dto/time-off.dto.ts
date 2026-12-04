import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsCalendarDate } from '../../holidays/dto/date-only.validator';
import { IsInstant } from './schedule.validators';

export class CreateTimeOffDto {
  @IsInstant()
  startsAt: string;

  @IsInstant()
  endsAt: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  reason: string;
}

export class TimeOffRangeQuery {
  @IsOptional()
  @IsCalendarDate()
  from?: string;

  @IsOptional()
  @IsCalendarDate()
  to?: string;
}
