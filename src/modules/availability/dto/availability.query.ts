import { Type } from 'class-transformer';
import {
  IsDivisibleBy,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { IsCalendarDate } from '../../holidays/dto/date-only.validator';
import {
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
} from '../entities/appointment-type.entity';
import { MAX_SEARCH_DAYS } from '../services/availability.service';

/** A whole week, day and night, of half-hour slots: what the week view of the agenda asks for. */
export const MAX_SLOTS = 7 * 48;

export class AvailabilityQueryDto {
  @IsUUID()
  professionalId: string;

  /** First day searched (clinic's local date). Defaults to today. */
  @IsOptional()
  @IsCalendarDate()
  from?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_SEARCH_DAYS)
  days?: number;

  /** Ignored when `appointmentTypeId` is given. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(MIN_DURATION_MINUTES)
  @Max(MAX_DURATION_MINUTES)
  @IsDivisibleBy(5)
  durationMinutes?: number;

  @IsOptional()
  @IsUUID()
  appointmentTypeId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(120)
  @IsDivisibleBy(5)
  stepMinutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_SLOTS)
  limit?: number;
}
