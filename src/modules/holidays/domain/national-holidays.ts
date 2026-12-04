import {
  addDays,
  calendarDate,
  CalendarDate,
  daysBetween,
  parseCalendarDate,
} from './calendar-date';
import { easterSunday } from './easter';
import { Holiday, HolidayType } from './holiday';

interface FixedHoliday {
  month: number;
  day: number;
  name: string;
  /** First year the date is a national holiday (inclusive). */
  since?: number;
}

/** Lei 662/1949, Lei 6.802/1980, Lei 10.607/2002 and Lei 14.759/2023. */
const FIXED: readonly FixedHoliday[] = [
  { month: 1, day: 1, name: 'Confraternização Universal' },
  { month: 4, day: 21, name: 'Tiradentes' },
  { month: 5, day: 1, name: 'Dia do Trabalho' },
  { month: 9, day: 7, name: 'Independência do Brasil' },
  { month: 10, day: 12, name: 'Nossa Senhora Aparecida' },
  { month: 11, day: 2, name: 'Finados' },
  { month: 11, day: 15, name: 'Proclamação da República' },
  {
    month: 11,
    day: 20,
    name: 'Dia Nacional de Zumbi e da Consciência Negra',
    since: 2024,
  },
  { month: 12, day: 25, name: 'Natal' },
];

/** Offsets from Easter Sunday. */
const MOVABLE: readonly {
  offset: number;
  name: string;
  type: HolidayType;
}[] = [
  { offset: -48, name: 'Carnaval (segunda-feira)', type: HolidayType.OPTIONAL },
  { offset: -47, name: 'Carnaval (terça-feira)', type: HolidayType.OPTIONAL },
  { offset: -2, name: 'Sexta-feira Santa', type: HolidayType.NATIONAL },
  { offset: 60, name: 'Corpus Christi', type: HolidayType.OPTIONAL },
];

/** National holidays and national optional days of `year`, by date. */
export function nationalHolidays(year: number): Holiday[] {
  const easter = easterSunday(year);

  const fixed = FIXED.filter(
    (h) => h.since === undefined || year >= h.since,
  ).map((h): Holiday => ({
    date: calendarDate(year, h.month, h.day),
    name: h.name,
    type: HolidayType.NATIONAL,
  }));
  const movable = MOVABLE.map((h): Holiday => ({
    date: addDays(easter, h.offset),
    name: h.name,
    type: h.type,
  }));

  return [...fixed, ...movable].sort((x, y) => x.date.localeCompare(y.date));
}

/** National holidays between `from` and `to`, both inclusive. */
export function nationalHolidaysBetween(
  from: CalendarDate,
  to: CalendarDate,
): Holiday[] {
  if (daysBetween(from, to) < 0) {
    return [];
  }
  const firstYear = parseCalendarDate(from).year;
  const lastYear = parseCalendarDate(to).year;
  const result: Holiday[] = [];
  for (let year = firstYear; year <= lastYear; year++) {
    for (const holiday of nationalHolidays(year)) {
      if (holiday.date >= from && holiday.date <= to) {
        result.push(holiday);
      }
    }
  }
  return result;
}
