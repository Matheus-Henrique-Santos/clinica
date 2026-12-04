import { daysBetween, weekday } from './calendar-date';
import { easterSunday } from './easter';

describe('easterSunday', () => {
  it.each([
    [2000, '2000-04-23'],
    [2008, '2008-03-23'],
    [2019, '2019-04-21'],
    [2025, '2025-04-20'],
    [2026, '2026-04-05'],
    [2027, '2027-03-28'],
    [2028, '2028-04-16'],
    [2029, '2029-04-01'],
    [2030, '2030-04-21'],
    [2038, '2038-04-25'],
  ])('computes Easter %i as %s', (year, expected) => {
    expect(easterSunday(year)).toBe(expected);
  });

  it('always lands on a Sunday between March 22 and April 25', () => {
    for (let year = 1900; year <= 2199; year++) {
      const easter = easterSunday(year);
      expect(weekday(easter)).toBe(0);
      expect(daysBetween(`${year}-03-22`, easter)).toBeGreaterThanOrEqual(0);
      expect(daysBetween(easter, `${year}-04-25`)).toBeGreaterThanOrEqual(0);
    }
  });

  it.each([1899, 2200, 2026.5])('rejects unsupported year %s', (year) => {
    expect(() => easterSunday(year)).toThrow(RangeError);
  });
});
