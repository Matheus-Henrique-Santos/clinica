import {
  addDays,
  daysBetween,
  InvalidCalendarDate,
  isCalendarDate,
  parseCalendarDate,
  weekday,
} from './calendar-date';

describe('calendar dates', () => {
  it.each(['2026-02-29', '2026-13-01', '2026-1-01', '01/02/2026', ''])(
    'rejects %p',
    (value) => {
      expect(() => parseCalendarDate(value)).toThrow(InvalidCalendarDate);
      expect(isCalendarDate(value)).toBe(false);
    },
  );

  it('accepts leap days only in leap years', () => {
    expect(isCalendarDate('2028-02-29')).toBe(true);
    expect(isCalendarDate('2100-02-29')).toBe(false);
  });

  it('adds days across months and years without time zone drift', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('counts whole days and weekdays', () => {
    expect(daysBetween('2026-01-01', '2027-01-01')).toBe(365);
    expect(daysBetween('2026-01-02', '2026-01-01')).toBe(-1);
    expect(weekday('2026-12-04')).toBe(5);
  });
});
