import { describe, expect, it } from 'vitest';
import { dateIn, formatLongDate, formatRate, formatShortDay, formatTime, greeting, nextIndex, shiftDate } from '../dashboardModel';

describe('dashboardModel', () => {
  it('shifts calendar dates across month and year boundaries', () => {
    expect(shiftDate('2027-02-28', 1)).toBe('2027-03-01');
    expect(shiftDate('2027-01-01', -1)).toBe('2026-12-31');
    expect(shiftDate('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('reads dates and times on the clinic clock, not the browser one', () => {
    // 01:30 UTC on the 3rd is still the 2nd at 22:30 in São Paulo.
    const instant = '2027-03-03T01:30:00Z';
    expect(dateIn('America/Sao_Paulo', new Date(instant))).toBe('2027-03-02');
    expect(formatTime(instant, 'America/Sao_Paulo')).toBe('22:30');
    expect(formatTime(instant, 'America/Manaus')).toBe('21:30');
  });

  it('formats days in Portuguese without drifting a day', () => {
    expect(formatLongDate('2027-03-02')).toBe('terça-feira, 2 de março');
    expect(formatShortDay('2027-03-07')).toEqual({ weekday: 'dom', day: '7' });
  });

  it('greets by the time of day', () => {
    expect(greeting(8)).toBe('Bom dia');
    expect(greeting(12)).toBe('Boa tarde');
    expect(greeting(19)).toBe('Boa noite');
  });

  it('shows the no-show rate as a percentage', () => {
    expect(formatRate(0.25)).toBe('25%');
    expect(formatRate(0.333)).toBe('33,3%');
    expect(formatRate(null)).toBe('—');
  });

  it('finds the first appointment still ahead', () => {
    const items = [{ startTime: '2027-03-02T11:00:00Z' }, { startTime: '2027-03-02T13:00:00Z' }];
    expect(nextIndex(items, new Date('2027-03-02T12:00:00Z'))).toBe(1);
    expect(nextIndex(items, new Date('2027-03-02T14:00:00Z'))).toBe(-1);
  });
});
