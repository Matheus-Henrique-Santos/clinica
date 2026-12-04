import { weekday } from './calendar-date';
import { HolidayType } from './holiday';
import { nationalHolidays, nationalHolidaysBetween } from './national-holidays';

const movable = (year: number) =>
  Object.fromEntries(
    nationalHolidays(year)
      .filter((h) => /Carnaval|Sexta-feira Santa|Corpus Christi/.test(h.name))
      .map((h) => [h.name, h.date]),
  );

describe('nationalHolidays', () => {
  it.each([
    [2025, '2025-03-03', '2025-03-04', '2025-04-18', '2025-06-19'],
    [2026, '2026-02-16', '2026-02-17', '2026-04-03', '2026-06-04'],
    [2027, '2027-02-08', '2027-02-09', '2027-03-26', '2027-05-27'],
    [2028, '2028-02-28', '2028-02-29', '2028-04-14', '2028-06-15'],
    [2029, '2029-02-12', '2029-02-13', '2029-03-30', '2029-05-31'],
    [2030, '2030-03-04', '2030-03-05', '2030-04-19', '2030-06-20'],
  ])(
    'places the Easter-based dates of %i',
    (year, carnivalMonday, carnivalTuesday, goodFriday, corpusChristi) => {
      expect(movable(year)).toEqual({
        'Carnaval (segunda-feira)': carnivalMonday,
        'Carnaval (terça-feira)': carnivalTuesday,
        'Sexta-feira Santa': goodFriday,
        'Corpus Christi': corpusChristi,
      });
    },
  );

  it('lists the 2026 calendar in date order with its types', () => {
    expect(
      nationalHolidays(2026).map((h) => [h.date, h.type] as const),
    ).toEqual([
      ['2026-01-01', HolidayType.NATIONAL],
      ['2026-02-16', HolidayType.OPTIONAL],
      ['2026-02-17', HolidayType.OPTIONAL],
      ['2026-04-03', HolidayType.NATIONAL],
      ['2026-04-21', HolidayType.NATIONAL],
      ['2026-05-01', HolidayType.NATIONAL],
      ['2026-06-04', HolidayType.OPTIONAL],
      ['2026-09-07', HolidayType.NATIONAL],
      ['2026-10-12', HolidayType.NATIONAL],
      ['2026-11-02', HolidayType.NATIONAL],
      ['2026-11-15', HolidayType.NATIONAL],
      ['2026-11-20', HolidayType.NATIONAL],
      ['2026-12-25', HolidayType.NATIONAL],
    ]);
  });

  it('only treats November 20 as national from 2024 on (Lei 14.759/2023)', () => {
    const dates = (year: number) => nationalHolidays(year).map((h) => h.date);
    expect(dates(2023)).not.toContain('2023-11-20');
    expect(dates(2024)).toContain('2024-11-20');
  });

  it('keeps each movable date on its weekday for every supported year', () => {
    for (let year = 1900; year <= 2199; year++) {
      const days = movable(year);
      expect(weekday(days['Carnaval (segunda-feira)'])).toBe(1);
      expect(weekday(days['Carnaval (terça-feira)'])).toBe(2);
      expect(weekday(days['Sexta-feira Santa'])).toBe(5);
      expect(weekday(days['Corpus Christi'])).toBe(4);
    }
  });
});

describe('nationalHolidaysBetween', () => {
  it('crosses the year boundary inclusively', () => {
    expect(
      nationalHolidaysBetween('2026-12-25', '2027-01-01').map((h) => h.date),
    ).toEqual(['2026-12-25', '2027-01-01']);
  });

  it('returns nothing for an inverted range', () => {
    expect(nationalHolidaysBetween('2026-12-31', '2026-01-01')).toEqual([]);
  });
});
