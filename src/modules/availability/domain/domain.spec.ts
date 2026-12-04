import { formatTimeOfDay, isTimeOfDay, minutesOfDay } from './time-of-day';
import { isValidTimeZone, wallClock, zonedInstant } from './zoned-time';
import { weeklySchedule } from './weekly-schedule';
import { freeSlots, Interval, peakConcurrency } from './slots';

const SP = 'America/Sao_Paulo';
const at = (iso: string) => new Date(iso).getTime();
const span = (from: string, to: string): Interval => ({
  start: at(from),
  end: at(to),
});

describe('time of day', () => {
  it('accepts only 24h HH:MM', () => {
    expect(isTimeOfDay('08:30')).toBe(true);
    expect(isTimeOfDay('23:59')).toBe(true);
    expect(isTimeOfDay('24:00')).toBe(false);
    expect(isTimeOfDay('8:30')).toBe(false);
    expect(isTimeOfDay('08:60')).toBe(false);
    expect(() => minutesOfDay('25:00')).toThrow('Horário inválido');
  });

  it('round-trips minutes', () => {
    expect(minutesOfDay('13:45')).toBe(825);
    expect(formatTimeOfDay(825)).toBe('13:45');
  });
});

describe('zoned time', () => {
  it('maps wall clock to instants in Brazilian zones', () => {
    expect(zonedInstant('2027-01-11', 8 * 60, SP).toISOString()).toBe(
      '2027-01-11T11:00:00.000Z',
    );
    expect(
      zonedInstant('2027-01-11', 8 * 60, 'America/Manaus').toISOString(),
    ).toBe('2027-01-11T12:00:00.000Z');
    expect(
      zonedInstant('2027-01-11', 8 * 60, 'America/Rio_Branco').toISOString(),
    ).toBe('2027-01-11T13:00:00.000Z');
  });

  it('rolls minutes past midnight into the next day', () => {
    expect(zonedInstant('2027-01-31', 24 * 60, SP).toISOString()).toBe(
      '2027-02-01T03:00:00.000Z',
    );
  });

  it('honours historical daylight saving time', () => {
    // São Paulo still observed DST in January 2018 (UTC−2).
    expect(zonedInstant('2018-01-15', 8 * 60, SP).toISOString()).toBe(
      '2018-01-15T10:00:00.000Z',
    );
  });

  it('reads the local date and minutes back', () => {
    expect(wallClock(new Date('2027-02-01T02:30:00Z'), SP)).toEqual({
      date: '2027-01-31',
      minutes: 23 * 60 + 30,
    });
  });

  it('validates IANA names', () => {
    expect(isValidTimeZone(SP)).toBe(true);
    expect(isValidTimeZone('America/Atlantis')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });
});

describe('weekly schedule', () => {
  it('is null when nothing was configured', () => {
    expect(weeklySchedule({})).toBeNull();
    expect(weeklySchedule({ workDays: [], workSchedule: null })).toBeNull();
  });

  it('applies default hours to work days and per-day overrides', () => {
    const schedule = weeklySchedule({
      workDays: ['monday', 'wednesday', 'saturday'],
      workStartTime: '08:00',
      workEndTime: '18:00',
      workSchedule: { saturday: { start: '08:00', end: '12:00' } },
    });

    expect(schedule).toEqual(
      new Map([
        [1, { start: 480, end: 1080 }],
        [3, { start: 480, end: 1080 }],
        [6, { start: 480, end: 720 }],
      ]),
    );
  });

  it('reads legacy values leniently instead of failing', () => {
    const schedule = weeklySchedule({
      workDays: ['Monday', ' friday '],
      workStartTime: '8:00',
      workEndTime: '12:00:00',
    });
    expect(schedule).toEqual(
      new Map([
        [1, { start: 480, end: 720 }],
        [5, { start: 480, end: 720 }],
      ]),
    );
  });

  it('treats an unusable schedule as not configured', () => {
    expect(
      weeklySchedule({
        workDays: ['segunda'],
        workStartTime: '08:00',
        workEndTime: '12:00',
      }),
    ).toBeNull();
    expect(
      weeklySchedule({
        workDays: ['monday'],
        workStartTime: '8h',
        workEndTime: '12h',
      }),
    ).toBeNull();
  });

  it('ignores overrides for days the professional does not work', () => {
    const schedule = weeklySchedule({
      workDays: ['monday'],
      workStartTime: '08:00',
      workEndTime: '12:00',
      workSchedule: { sunday: { start: '08:00', end: '12:00' } },
    });
    expect([...schedule!.keys()]).toEqual([1]);
  });
});

describe('peakConcurrency', () => {
  const range = span('2027-01-11T12:00:00Z', '2027-01-11T13:00:00Z');

  it('treats back-to-back appointments as not overlapping', () => {
    expect(
      peakConcurrency(
        [
          span('2027-01-11T11:00:00Z', '2027-01-11T12:00:00Z'),
          span('2027-01-11T13:00:00Z', '2027-01-11T14:00:00Z'),
        ],
        range,
      ),
    ).toBe(0);
  });

  it('counts only appointments running at the same moment', () => {
    // 12:00–12:30 and 12:30–13:00 never coincide; 12:15–12:45 meets both.
    const booked = [
      span('2027-01-11T12:00:00Z', '2027-01-11T12:30:00Z'),
      span('2027-01-11T12:30:00Z', '2027-01-11T13:00:00Z'),
    ];
    expect(peakConcurrency(booked, range)).toBe(1);
    expect(
      peakConcurrency(
        [...booked, span('2027-01-11T12:15:00Z', '2027-01-11T12:45:00Z')],
        range,
      ),
    ).toBe(2);
  });
});

describe('freeSlots', () => {
  const window = span('2027-01-11T11:00:00Z', '2027-01-11T14:00:00Z');
  const base = {
    windows: [window],
    busy: [],
    blocked: [],
    capacity: 1,
    durationMs: 60 * 60_000,
    stepMs: 30 * 60_000,
    notBefore: 0,
    limit: 50,
  };
  const starts = (slots: { start: number }[]) =>
    slots.map((s) => new Date(s.start).toISOString().slice(11, 16));

  it('fits slots inside the window on the step grid', () => {
    expect(starts(freeSlots(base))).toEqual([
      '11:00',
      '11:30',
      '12:00',
      '12:30',
      '13:00',
    ]);
  });

  it('skips busy slots at capacity 1 and keeps them open at capacity 2', () => {
    const busy = [span('2027-01-11T12:00:00Z', '2027-01-11T13:00:00Z')];

    expect(starts(freeSlots({ ...base, busy }))).toEqual(['11:00', '13:00']);

    const shared = freeSlots({ ...base, busy, capacity: 2 });
    expect(starts(shared)).toHaveLength(5);
    expect(shared.map((s) => s.remaining)).toEqual([2, 1, 1, 1, 2]);
  });

  it('never touches blocked time, past instants or exceeds the limit', () => {
    const blocked = [span('2027-01-11T12:45:00Z', '2027-01-11T13:15:00Z')];
    expect(
      starts(
        freeSlots({
          ...base,
          blocked,
          notBefore: at('2027-01-11T11:10:00Z'),
        }),
      ),
    ).toEqual(['11:30']);
    expect(freeSlots({ ...base, limit: 2 })).toHaveLength(2);
  });
});
