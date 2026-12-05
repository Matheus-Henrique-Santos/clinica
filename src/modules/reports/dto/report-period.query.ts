import { BadRequestException } from '@nestjs/common';
import { IsEnum, IsOptional } from 'class-validator';
import { IsCalendarDate } from '../../holidays/dto/date-only.validator';
import { daysBetween } from '../../holidays/domain/calendar-date';
import { AppointmentStatus } from '../../appointments/entities/appointment.entity';

export const MAX_REPORT_SPAN_DAYS = 366;

/** `?startDate=AAAA-MM-DD&endDate=AAAA-MM-DD`, both days included. */
export class ReportPeriodQuery {
  @IsCalendarDate()
  startDate: string;

  @IsCalendarDate()
  endDate: string;

  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;
}

/**
 * Turns the validated days into the instants the reports filter on: from the
 * first moment of `startDate` to the last of `endDate`. A reversed or
 * longer-than-a-year period is a 400 instead of an empty or huge export.
 */
export function reportRange(query: ReportPeriodQuery): {
  start: Date;
  end: Date;
} {
  const span = daysBetween(query.startDate, query.endDate);
  if (span < 0) {
    throw new BadRequestException(
      'A data inicial deve ser anterior ou igual à final',
    );
  }
  if (span + 1 > MAX_REPORT_SPAN_DAYS) {
    throw new BadRequestException(
      `Escolha um período de no máximo ${MAX_REPORT_SPAN_DAYS} dias`,
    );
  }
  return {
    start: new Date(`${query.startDate}T00:00:00.000Z`),
    end: new Date(`${query.endDate}T23:59:59.999Z`),
  };
}
