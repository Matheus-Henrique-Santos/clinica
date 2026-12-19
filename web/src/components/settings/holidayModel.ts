import type { ClinicHoliday } from '../../services/schedule.service';
import { formatCalendarDate } from '../../utils/datetime';

export const HOLIDAY_LABELS: Record<ClinicHoliday['type'], string> = {
  closure: 'Clínica fechada',
  municipal: 'Feriado municipal',
  state: 'Feriado estadual',
};

const FULL = { day: '2-digit', month: '2-digit', year: 'numeric' } as const;

/** "27/12/2027 a 31/12/2027", "02/08/2027" or "Todo ano, 25 de janeiro". */
export function holidayPeriod({ startDate, endDate, recurringYearly }: ClinicHoliday): string {
  if (recurringYearly) return `Todo ano, ${formatCalendarDate(startDate, { day: 'numeric', month: 'long' })}`;
  const start = formatCalendarDate(startDate, FULL);
  return startDate === endDate ? start : `${start} a ${formatCalendarDate(endDate, FULL)}`;
}

export const isPast = (holiday: ClinicHoliday, today: string) => !holiday.recurringYearly && holiday.endDate < today;

/** What still closes the agenda first, in date order; then the past, latest first. */
export function byRelevance(holidays: ClinicHoliday[], today: string): ClinicHoliday[] {
  const past = holidays.filter((h) => isPast(h, today)).sort((a, b) => b.startDate.localeCompare(a.startDate));
  // A yearly entry counts by its next day, not by the year it was registered in.
  const next = (h: ClinicHoliday) => {
    if (!h.recurringYearly) return h.startDate;
    const thisYear = `${today.slice(0, 4)}${h.startDate.slice(4)}`;
    const upcoming = thisYear >= today ? thisYear : `${Number(today.slice(0, 4)) + 1}${h.startDate.slice(4)}`;
    return upcoming >= h.startDate ? upcoming : h.startDate;
  };
  const current = holidays.filter((h) => !isPast(h, today)).sort((a, b) => next(a).localeCompare(next(b)));
  return [...current, ...past];
}
