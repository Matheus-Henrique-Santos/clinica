import { Transform } from 'class-transformer';
import {
  ArrayUnique,
  IsString,
  IsOptional,
  IsArray,
  IsIn,
  IsInt,
  IsUUID,
  IsEmail,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { MayBeOmitted } from '../../../shared/validation/optional';
import { WEEKDAY_NAMES } from '../../availability/domain/weekly-schedule';
import {
  IsAfterTimeOf,
  IsTimeOfDay,
  IsWorkSchedule,
} from '../../availability/dto/schedule.validators';

/** Empty form fields clear the value instead of failing the format check. */
const emptyToNull = ({ value }: { value: unknown }) =>
  value === '' ? null : value;

export class CreateProfessionalDto {
  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsString()
  firstName: string;

  @IsString()
  lastName: string;

  /** Every professional needs a login: e-mail is required unless `userId` is given. */
  @ValidateIf((dto: CreateProfessionalDto) => !dto.userId || !!dto.email)
  @IsEmail()
  email?: string;

  @IsString()
  specialty: string;

  @IsOptional()
  @IsString()
  licenseNumber?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  crp?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(WEEKDAY_NAMES, { each: true })
  workDays?: string[];

  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @IsTimeOfDay()
  workStartTime?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, value) => value !== null)
  @IsTimeOfDay()
  @IsAfterTimeOf('workStartTime')
  workEndTime?: string | null;

  /** Per-day hours that override workStartTime/workEndTime. */
  @IsOptional()
  @IsWorkSchedule()
  workSchedule?: Record<string, { start: string; end: string }> | null;

  /** Patients this professional can see at the same time (1 = no overlap). */
  @MayBeOmitted()
  @IsInt()
  @Min(1)
  @Max(20)
  maxConcurrentAppointments?: number;
}
