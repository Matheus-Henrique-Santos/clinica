import { DEFAULT_TIME_ZONE, formatLocal } from './local-format';

describe('formatLocal', () => {
  // 02:30 UTC on Dec 6 is still Dec 5 in São Paulo (UTC−3) and in Manaus (UTC−4).
  const instant = new Date('2026-12-06T02:30:00Z');
  const originalTz = process.env.TZ;

  afterEach(() => {
    process.env.TZ = originalTz;
  });

  it('formats in the given time zone, whatever the process time zone is', () => {
    for (const tz of ['UTC', 'Asia/Tokyo', 'America/Sao_Paulo']) {
      process.env.TZ = tz;
      expect(formatLocal(instant, 'America/Sao_Paulo', 'date')).toBe(
        '05/12/2026',
      );
      expect(formatLocal(instant, 'America/Sao_Paulo', 'time')).toBe('23:30');
      expect(formatLocal(instant, 'America/Manaus', 'time')).toBe('22:30');
    }
  });

  it('writes the long form in Portuguese with the local day and hour', () => {
    const long = formatLocal(instant, 'America/Sao_Paulo', 'long');
    expect(long).toContain('sábado');
    expect(long).toContain('5 de dezembro de 2026');
    expect(long).toContain('23:30');
  });

  it('falls back to São Paulo when the clinic has no time zone', () => {
    expect(DEFAULT_TIME_ZONE).toBe('America/Sao_Paulo');
    expect(formatLocal(instant, null, 'time')).toBe('23:30');
    expect(formatLocal(instant, '', 'date')).toBe('05/12/2026');
  });
});
