import { IsEnum } from 'class-validator';
import { AppointmentStatus } from '../entities/appointment.entity';

export class ChangeStatusDto {
  @IsEnum(AppointmentStatus)
  status: AppointmentStatus;
}
