import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDivisibleBy,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { IsCalendarDate } from '../../holidays/dto/date-only.validator';
import {
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
} from '../../availability/entities/appointment-type.entity';
import { MAX_SERIES_SESSIONS } from '../../availability/domain/series';
import {
  IsInstant,
  IsTimeOfDay,
} from '../../availability/dto/schedule.validators';

/** "10 sessions, Mondays and Wednesdays at 09:00 from 2027-02-01". */
export class SeriesRuleDto {
  @IsUUID()
  professionalId: string;

  @IsOptional()
  @IsUUID()
  patientId?: string;

  /** Session length comes from the type when given. */
  @IsOptional()
  @IsUUID()
  appointmentTypeId?: string;

  @ValidateIf((dto: SeriesRuleDto) => !dto.appointmentTypeId)
  @Type(() => Number)
  @IsInt()
  @Min(MIN_DURATION_MINUTES)
  @Max(MAX_DURATION_MINUTES)
  @IsDivisibleBy(5)
  durationMinutes?: number;

  @IsCalendarDate()
  startDate: string;

  /** Local start time (HH:MM, clinic time zone). */
  @IsTimeOfDay()
  startTime: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  weekdays: number[];

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_SERIES_SESSIONS)
  sessions: number;
}

export class CreateSeriesDto extends SeriesRuleDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  /** Price of each session, in reais; null clears it. The column holds up to 99,999,999.99. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99_999_999.99)
  value?: number;

  /**
   * Starts shown in the preview the user confirmed. If the agenda changed
   * since then the package is not booked (409) and must be previewed again.
   */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_SERIES_SESSIONS)
  @IsInstant({ each: true })
  expectedStarts: string[];
}

export class SeriesFollowingDto {
  /** First session affected; it and every later open session change. */
  @IsUUID()
  fromAppointmentId: string;
}

export class RescheduleSeriesDto extends SeriesFollowingDto {
  /** New local start time for the remaining sessions (same days). */
  @IsTimeOfDay()
  startTime: string;
}
