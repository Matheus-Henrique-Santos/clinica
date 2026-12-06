import { afterEach, describe, expect, it } from 'vitest';
import {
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
});
