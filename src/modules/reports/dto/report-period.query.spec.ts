import { BadRequestException } from '@nestjs/common';
import { formatLocal } from '../../../shared/time/local-format';
import { reportRange } from './report-period.query';

const march = { startDate: '2026-03-01', endDate: '2026-03-31' };

describe('reportRange', () => {
  it('covers both days entirely on the clinic clock (São Paulo by default)', () => {
    const { start, end } = reportRange(march);
    expect(start.toISOString()).toBe('2026-03-01T03:00:00.000Z');
    expect(end.toISOString()).toBe('2026-04-01T02:59:59.999Z');
  });

  it('follows the clinic time zone', () => {
    const utc = reportRange(march, 'UTC');
    expect(utc.start.toISOString()).toBe('2026-03-01T00:00:00.000Z');
    expect(utc.end.toISOString()).toBe('2026-03-31T23:59:59.999Z');

    const manaus = reportRange(march, 'America/Manaus');
    expect(manaus.start.toISOString()).toBe('2026-03-01T04:00:00.000Z');
    expect(manaus.end.toISOString()).toBe('2026-04-01T03:59:59.999Z');
  });

  it('keeps whole days across a daylight saving change', () => {
    // New York moves to UTC-4 on 2026-03-08.
    const { start, end } = reportRange(
      { startDate: '2026-03-01', endDate: '2026-03-08' },
      'America/New_York',
    );
    expect(start.toISOString()).toBe('2026-03-01T05:00:00.000Z');
    expect(end.toISOString()).toBe('2026-03-09T03:59:59.999Z');
  });

  it('labels the period with the days the user picked', () => {
    for (const zone of ['America/Sao_Paulo', 'America/Manaus', 'Asia/Tokyo']) {
      const { start, end } = reportRange(march, zone);
      expect(formatLocal(start, zone, 'date')).toBe('01/03/2026');
      expect(formatLocal(end, zone, 'date')).toBe('31/03/2026');
    }
  });

  it('accepts a single day and a full leap year', () => {
    expect(() =>
      reportRange({ startDate: '2026-03-01', endDate: '2026-03-01' }),
    ).not.toThrow();
    expect(() =>
      reportRange({ startDate: '2028-01-01', endDate: '2028-12-31' }),
    ).not.toThrow();
  });

  it.each([
    ['2026-03-02', '2026-03-01'],
    ['2026-01-01', '2027-01-02'],
  ])('rejects %s → %s', (startDate, endDate) => {
    expect(() => reportRange({ startDate, endDate })).toThrow(
      BadRequestException,
    );
  });
});
