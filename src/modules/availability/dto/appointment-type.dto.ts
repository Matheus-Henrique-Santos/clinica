import {
  IsBoolean,
  IsDivisibleBy,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Trim } from '../../../shared/validation/trim';
import {
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
} from '../entities/appointment-type.entity';
import { Changes, MayBeOmitted } from '../../../shared/validation/optional';

export class CreateAppointmentTypeDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name: string;

  @IsInt()
  @Min(MIN_DURATION_MINUTES)
  @Max(MAX_DURATION_MINUTES)
  @IsDivisibleBy(5)
  durationMinutes: number;

  /** Suggested price of the session, in reais; null clears it. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99_999_999.99)
  defaultPrice?: number | null;

  @MayBeOmitted()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateAppointmentTypeDto extends Changes(
  CreateAppointmentTypeDto,
) {}
