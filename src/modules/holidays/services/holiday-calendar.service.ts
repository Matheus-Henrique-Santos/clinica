import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';
import { Clinic } from '../../clinics/entities/clinic.entity';
import {
  addDays,
  calendarDate,
  CalendarDate,
  daysBetween,
  parseCalendarDate,
} from '../domain/calendar-date';
import { Holiday, HolidayType } from '../domain/holiday';
import {
  SCHEDULING_PORT,
  type SchedulingPort,
} from '../../scheduling/scheduling.port';
import { ClinicHoliday } from '../entities/clinic-holiday.entity';

/** Widest window one calendar request may span (inclusive days). */
export const MAX_CALENDAR_RANGE_DAYS = 400;

export interface CalendarHoliday extends Holiday {
  /** Whether the clinic is closed that day (no appointments offered). */
  closed: boolean;
  source: 'national' | 'clinic';
  clinicHolidayId?: string;
}

/**
 * Merges the computed national calendar with the clinic's own holidays and
 * closures, expanded day by day. The agenda and the availability search use
 * `closedDates` to skip days the clinic does not open.
 */
@Injectable()
export class HolidayCalendarService {
  constructor(
    @InjectRepository(ClinicHoliday)
    private readonly holidays: Repository<ClinicHoliday>,
    @InjectRepository(Clinic)
    private readonly clinics: Repository<Clinic>,
    @Inject(SCHEDULING_PORT)
    private readonly scheduling: SchedulingPort,
  ) {}

  async between(
    clinicId: string,
    from: CalendarDate,
    to: CalendarDate,
  ): Promise<CalendarHoliday[]> {
    assertRange(from, to);

    const clinic = await this.clinics.findOne({
      where: { id: clinicId },
      select: { id: true, observesOptionalHolidays: true },
    });
    if (!clinic) {
      throw new NotFoundException('Clínica não encontrada');
    }

    // National days come through the agenda port: computed here (local
    // driver) or from the shared agenda service.
    const national = (await this.scheduling.nationalHolidays(from, to)).map(
      (h): CalendarHoliday => ({
        ...h,
        closed:
          h.type !== HolidayType.OPTIONAL || clinic.observesOptionalHolidays,
        source: 'national',
      }),
    );

    const stored = await this.holidays.find({
      where: [
        {
          clinicId,
          recurringYearly: false,
          startDate: LessThanOrEqual(to),
          endDate: MoreThanOrEqual(from),
        },
        { clinicId, recurringYearly: true },
      ],
    });
    const local = stored.flatMap((entry) => expand(entry, from, to));

    return [...national, ...local].sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        Number(a.source === 'clinic') - Number(b.source === 'clinic'),
    );
  }

  /** Sorted, distinct days in the range on which the clinic is closed. */
  async closedDates(
    clinicId: string,
    from: CalendarDate,
    to: CalendarDate,
  ): Promise<CalendarDate[]> {
    const days = await this.between(clinicId, from, to);
    return [...new Set(days.filter((d) => d.closed).map((d) => d.date))];
  }
}

function assertRange(from: CalendarDate, to: CalendarDate): void {
  const span = daysBetween(from, to);
  if (span < 0) {
    throw new BadRequestException('"from" deve ser anterior ou igual a "to"');
  }
  if (span + 1 > MAX_CALENDAR_RANGE_DAYS) {
    throw new BadRequestException(
      `Consulte no máximo ${MAX_CALENDAR_RANGE_DAYS} dias por vez`,
    );
  }
}

function expand(
  entry: ClinicHoliday,
  from: CalendarDate,
  to: CalendarDate,
): CalendarHoliday[] {
  const toHoliday = (date: CalendarDate): CalendarHoliday => ({
    date,
    name: entry.name,
    type: entry.type,
    closed: true,
    source: 'clinic',
    clinicHolidayId: entry.id,
  });

  if (entry.recurringYearly) {
    const { month, day } = parseCalendarDate(entry.startDate);
    const firstYear = Math.max(
      parseCalendarDate(from).year,
      parseCalendarDate(entry.startDate).year,
    );
    const days: CalendarHoliday[] = [];
    for (let year = firstYear; year <= parseCalendarDate(to).year; year++) {
      const date = calendarDate(year, month, day);
      if (date >= from && date <= to) {
        days.push(toHoliday(date));
      }
    }
    return days;
  }

  const days: CalendarHoliday[] = [];
  const last = entry.endDate < to ? entry.endDate : to;
  for (
    let date = entry.startDate > from ? entry.startDate : from;
    date <= last;
    date = addDays(date, 1)
  ) {
    days.push(toHoliday(date));
  }
  return days;
}
