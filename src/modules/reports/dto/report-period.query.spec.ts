import { BadRequestException } from '@nestjs/common';
import { reportRange } from './report-period.query';

describe('reportRange', () => {
  it('covers both days entirely', () => {
    const { start, end } = reportRange({
      startDate: '2026-03-01',
      endDate: '2026-03-31',
    });
    expect(start.toISOString()).toBe('2026-03-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2026-03-31T23:59:59.999Z');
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
