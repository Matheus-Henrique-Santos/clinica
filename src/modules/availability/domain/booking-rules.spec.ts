import {
  AvailabilityContext,
  bookingViolation,
  localDates,
  workingWindows,
} from './booking-rules';
import { freeSlots, Interval } from './slots';
import { weeklySchedule } from './weekly-schedule';

const SP = 'America/Sao_Paulo';
const span = (from: string, to: string): Interval => ({
  start: new Date(from).getTime(),
  end: new Date(to).getTime(),
});

const context = (
  overrides: Partial<AvailabilityContext> = {},
): AvailabilityContext => ({
  timeZone: SP,
  schedule: weeklySchedule({
    workDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
    workStartTime: '08:00',
    workEndTime: '12:00',
  }),
  closed: new Map(),
  timeOff: [],
  busy: [],
  capacity: 1,
  ...overrides,
});

describe('workingWindows', () => {
  it('crosses the month boundary and skips weekends', () => {
    // Fri 29/01, Sat 30, Sun 31, Mon 01/02.
    const windows = workingWindows(context(), '2027-01-29', '2027-02-01');
    expect(windows.map((w) => new Date(w.start).toISOString())).toEqual([
      '2027-01-29T11:00:00.000Z',
      '2027-02-01T11:00:00.000Z',
    ]);
  });

  it('skips Carnaval when the clinic closes on it', () => {
    const closed = new Map([
      ['2027-02-08', 'Carnaval'],
      ['2027-02-09', 'Carnaval'],
    ]);
    const windows = workingWindows(
      context({ closed }),
      '2027-02-08',
      '2027-02-10',
    );
    expect(windows).toHaveLength(1);
    expect(new Date(windows[0].start).toISOString()).toBe(
      '2027-02-10T11:00:00.000Z',
    );
  });

  it('returns nothing when hours were never configured', () => {
    expect(
      workingWindows(context({ schedule: null }), '2027-02-01', '2027-02-05'),
    ).toEqual([]);
  });
});

describe('bookingViolation', () => {
  // Monday 11/01/2027, 09:00–10:00 in São Paulo.
  const slot = span('2027-01-11T12:00:00Z', '2027-01-11T13:00:00Z');

  it('accepts a slot inside working hours', () => {
    expect(bookingViolation(context(), slot)).toBeNull();
  });

  it('rejects a closed day by name', () => {
    expect(
      bookingViolation(
        context({ closed: new Map([['2027-01-11', 'Recesso']]) }),
        slot,
      ),
    ).toEqual({ kind: 'closed', date: '2027-01-11', name: 'Recesso' });
  });

  it('rejects slots leaking past the end of the shift', () => {
    expect(
      bookingViolation(
        context(),
        span('2027-01-11T14:30:00Z', '2027-01-11T15:30:00Z'),
      ),
    ).toEqual({ kind: 'outside-hours' });
    expect(
      bookingViolation(
        context(),
        span('2027-01-09T12:00:00Z', '2027-01-09T13:00:00Z'),
      ),
    ).toEqual({ kind: 'outside-hours' });
  });

  it('does not enforce hours when none were configured', () => {
    expect(
      bookingViolation(
        context({ schedule: null }),
        span('2027-01-09T12:00:00Z', '2027-01-09T13:00:00Z'),
      ),
    ).toBeNull();
  });

  it('rejects time off with its reason', () => {
    expect(
      bookingViolation(
        context({
          timeOff: [
            {
              ...span('2027-01-11T12:30:00Z', '2027-01-11T15:00:00Z'),
              reason: 'Curso',
            },
          ],
        }),
        slot,
      ),
    ).toEqual({ kind: 'time-off', reason: 'Curso' });
  });

  it('allows overlap up to capacity and blocks the next one', () => {
    const busy = [span('2027-01-11T12:00:00Z', '2027-01-11T13:00:00Z')];
    expect(bookingViolation(context({ busy, capacity: 2 }), slot)).toBeNull();
    expect(
      bookingViolation(
        context({ busy: [...busy, ...busy], capacity: 2 }),
        slot,
      ),
    ).toEqual({ kind: 'capacity', booked: 2, capacity: 2 });
  });
});

describe('search and booking agree', () => {
  it('every free slot is bookable', () => {
    const ctx = context({
      capacity: 2,
      busy: [
        span('2027-01-11T11:00:00Z', '2027-01-11T12:00:00Z'),
        span('2027-01-11T11:30:00Z', '2027-01-11T12:30:00Z'),
      ],
      timeOff: [
        {
          ...span('2027-01-12T11:00:00Z', '2027-01-13T15:00:00Z'),
          reason: 'Congresso',
        },
      ],
      closed: new Map([['2027-01-14', 'Bloqueio']]),
    });
    const slots = freeSlots({
      windows: workingWindows(ctx, '2027-01-11', '2027-01-15'),
      busy: ctx.busy,
      blocked: ctx.timeOff,
      capacity: ctx.capacity,
      durationMs: 45 * 60_000,
      stepMs: 15 * 60_000,
      notBefore: 0,
      limit: 500,
    });

    expect(slots.length).toBeGreaterThan(0);
    for (const s of slots) {
      expect(bookingViolation(ctx, s)).toBeNull();
    }
    expect(new Set(slots.map((s) => localDates(s, SP)[0]))).toEqual(
      new Set(['2027-01-11', '2027-01-15']),
    );
  });
});
