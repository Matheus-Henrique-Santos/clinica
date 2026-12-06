import { afterEach, describe, expect, it } from 'vitest';
import {
  addCalendarDays,
  calendarWeekday,
  clinicDate,
  clinicInstant,
  clinicTime,
  clinicTimeZone,
  DEFAULT_TIME_ZONE,
  formatCalendarDate,
  formatClock,
  formatDateTime,
  setClinicTimeZone,
} from '../datetime';

describe('datetime', () => {
  const originalTz = process.env.TZ;

  afterEach(() => {
    process.env.TZ = originalTz;
    setClinicTimeZone(undefined);
  });

  it('formats instants on the clinic clock, not the process clock', () => {
    process.env.TZ = 'UTC';
    // 01:30 UTC on the 6th is still 22:30 on the 5th in São Paulo.
    const instant = '2026-12-06T01:30:00Z';

    expect(clinicTimeZone()).toBe(DEFAULT_TIME_ZONE);
    expect(formatClock(instant)).toBe('22:30');
    expect(formatDateTime(instant)).toContain('05/12/2026');
    expect(formatDateTime(instant)).toContain('22:30');

    process.env.TZ = 'Asia/Tokyo';
    expect(formatClock(instant)).toBe('22:30');
  });

  it('follows the clinic zone from the profile and ignores unknown zones', () => {
    setClinicTimeZone('America/Manaus');
    expect(formatClock('2026-12-06T01:30:00Z')).toBe('21:30');

    setClinicTimeZone('Mars/Olympus');
    expect(clinicTimeZone()).toBe(DEFAULT_TIME_ZONE);
    setClinicTimeZone(null);
    expect(clinicTimeZone()).toBe(DEFAULT_TIME_ZONE);
  });

  it('keeps calendar dates on their own day in any process zone', () => {
    for (const tz of ['UTC', 'America/Sao_Paulo', 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      process.env.TZ = tz;
      expect(formatCalendarDate('2026-12-07', { weekday: 'long', day: '2-digit', month: 'long' })).toBe(
        'segunda-feira, 07 de dezembro',
      );
    }
  });

  it('turns the clinic wall clock into the instant the API stores, in any browser zone', () => {
    for (const tz of ['UTC', 'America/Manaus', 'Asia/Tokyo', 'America/Sao_Paulo']) {
      process.env.TZ = tz;
      // 14:30 at the clinic is 17:30 UTC — never 18:30 because the laptop is in Manaus.
      expect(clinicInstant('2026-12-07', '14:30').toISOString()).toBe('2026-12-07T17:30:00.000Z');
      expect(clinicDate('2026-12-07T17:30:00Z')).toBe('2026-12-07');
      expect(clinicTime('2026-12-07T17:30:00Z')).toBe('14:30');
      // Late evening at the clinic is already the next day in UTC.
      expect(clinicDate('2026-12-08T01:30:00Z')).toBe('2026-12-07');
      expect(clinicTime('2026-12-08T01:30:00Z')).toBe('22:30');
    }
  });

  it('round-trips through another clinic zone', () => {
    setClinicTimeZone('America/Manaus');
    const instant = clinicInstant('2026-12-07', '08:00');
    expect(instant.toISOString()).toBe('2026-12-07T12:00:00.000Z');
    expect(clinicDate(instant)).toBe('2026-12-07');
    expect(clinicTime(instant)).toBe('08:00');
  });

  it('handles daylight-saving transitions without losing the hour', () => {
    const ny = 'America/New_York';
    // Spring forward: 02:30 does not exist and moves past the gap.
    expect(clinicInstant('2027-03-14', '02:30', ny).toISOString()).toBe('2027-03-14T07:30:00.000Z');
    expect(clinicInstant('2027-03-14', '03:30', ny).toISOString()).toBe('2027-03-14T07:30:00.000Z');
    // Fall back: 01:30 happens twice; the first one wins.
    expect(clinicInstant('2027-11-07', '01:30', ny).toISOString()).toBe('2027-11-07T05:30:00.000Z');
    expect(clinicInstant('2027-11-07', '12:00', ny).toISOString()).toBe('2027-11-07T17:00:00.000Z');
  });

  it('moves calendar dates and reads their weekday without a zone', () => {
    for (const tz of ['UTC', 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      process.env.TZ = tz;
      expect(addCalendarDays('2026-12-31', 1)).toBe('2027-01-01');
      expect(addCalendarDays('2027-03-01', -1)).toBe('2027-02-28');
      expect(calendarWeekday('2026-12-07')).toBe(1);
      expect(calendarWeekday('2026-12-06')).toBe(0);
    }
  });
});
