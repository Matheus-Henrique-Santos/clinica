import { IsEnum, IsOptional, IsUUID, ValidateIf } from 'class-validator';
import { IsInstant } from '../../availability/dto/schedule.validators';
import { AppointmentStatus } from '../entities/appointment.entity';

/** Widest window one listing may cover (a month view plus its edges). */
export const MAX_LIST_RANGE_DAYS = 62;

/** Without a window, the listing covers this many days before and after now. */
export const DEFAULT_LIST_WINDOW_DAYS = 30;

export class ListAppointmentsQuery {
  @IsOptional()
  @IsUUID()
  patientId?: string;

  @IsOptional()
  @IsUUID()
  professionalId?: string;

  @IsOptional()
  @IsUUID()
  roomId?: string;

  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;

  /**
   * Window start (inclusive); without a window the listing covers the 30
   * days before and after now. Appointments that overlap the window are
   * returned, so a session crossing midnight shows on both days.
   */
  @ValidateIf((q: ListAppointmentsQuery) => q.endDate !== undefined)
  @IsInstant()
  startDate?: string;

  /** Window end (exclusive); required together with `startDate`. */
  @ValidateIf((q: ListAppointmentsQuery) => q.startDate !== undefined)
  @IsInstant()
  endDate?: string;
}
