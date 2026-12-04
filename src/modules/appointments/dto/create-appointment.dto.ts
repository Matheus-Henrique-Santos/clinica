import {
  IsUUID,
  IsOptional,
  IsString,
  IsNumber,
  IsBoolean,
  Min,
  ValidateIf,
} from 'class-validator';
import { IsInstant } from '../../availability/dto/schedule.validators';

export class CreateAppointmentDto {
  @IsOptional()
  @IsUUID()
  patientId?: string;

  @IsUUID()
  professionalId: string;

  @IsInstant()
  startTime: string;

  /** Optional when `appointmentTypeId` is given: end = start + duration. */
  @ValidateIf(
    (dto: CreateAppointmentDto) =>
      !dto.appointmentTypeId || dto.endTime !== undefined,
  )
  @IsInstant()
  endTime?: string;

  @IsOptional()
  @IsUUID()
  appointmentTypeId?: string;

  @IsOptional()
  @IsUUID()
  roomId?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  value?: number;

  @IsOptional()
  @IsString()
  healthInsuranceCode?: string;

  @IsOptional()
  @IsBoolean()
  isRecurring?: boolean;

  @IsOptional()
  @IsString()
  recurringPattern?: string;
}
