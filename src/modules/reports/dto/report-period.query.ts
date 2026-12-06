import { BadRequestException } from '@nestjs/common';
import { IsEnum, IsOptional } from 'class-validator';
import { IsCalendarDate } from '../../holidays/dto/date-only.validator';
import { addDays, daysBetween } from '../../holidays/domain/calendar-date';
import { zonedInstant } from '../../availability/domain/zoned-time';
import { DEFAULT_TIME_ZONE } from '../../../shared/time/local-format';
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
 * first moment of `startDate` to the last of `endDate` on the clinic's clock
 * (UTC days would pull in the evening before and drop the last evening of the
 * period in São Paulo). A reversed or longer-than-a-year period is a 400
 * instead of an empty or huge export.
 */
export function reportRange(
  query: Pick<ReportPeriodQuery, 'startDate' | 'endDate'>,
  timeZone?: string | null,
): {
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
  const zone = timeZone || DEFAULT_TIME_ZONE;
  return {
    start: zonedInstant(query.startDate, 0, zone),
    end: new Date(
      zonedInstant(addDays(query.endDate, 1), 0, zone).getTime() - 1,
    ),
  };
}
