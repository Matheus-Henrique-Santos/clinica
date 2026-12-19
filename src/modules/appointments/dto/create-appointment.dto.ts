import {
  IsUUID,
  IsOptional,
  IsString,
  IsNumber,
  Max,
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

  /** Price of the session, in reais; null clears it. The column holds up to 99,999,999.99. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99_999_999.99)
  value?: number;

  @IsOptional()
  @IsString()
  healthInsuranceCode?: string;
}
