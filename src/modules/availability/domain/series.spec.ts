import { AvailabilityContext } from './booking-rules';
import {
  MAX_SERIES_SPAN_DAYS,
  planSeries,
  SeriesRule,
  skipReasonText,
} from './series';
import { weeklySchedule } from './weekly-schedule';

const SP = 'America/Sao_Paulo';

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

// Mondays and Wednesdays at 09:00, 50 minutes.
const rule = (overrides: Partial<SeriesRule> = {}): SeriesRule => ({
  startDate: '2027-02-01',
  weekdays: [1, 3],
  startMinutes: 9 * 60,
  durationMinutes: 50,
  sessions: 4,
  ...overrides,
});

const now = new Date('2027-01-01T00:00:00Z');

describe('planSeries', () => {
  it('places sessions on the chosen weekdays at the local time', () => {
    const plan = planSeries(context(), rule(), now);

    expect(plan.complete).toBe(true);
    expect(plan.until).toBe('2027-02-10');
    expect(
      plan.occurrences.map((o) => [o.date, o.start.toISOString(), o.status]),
    ).toEqual([
      ['2027-02-01', '2027-02-01T12:00:00.000Z', 'scheduled'],
      ['2027-02-03', '2027-02-03T12:00:00.000Z', 'scheduled'],
      ['2027-02-08', '2027-02-08T12:00:00.000Z', 'scheduled'],
      ['2027-02-10', '2027-02-10T12:00:00.000Z', 'scheduled'],
    ]);
    expect(plan.occurrences[0].end.toISOString()).toBe(
      '2027-02-01T12:50:00.000Z',
    );
  });

  it('skips closed days and full times, pushing the package further out', () => {
    const plan = planSeries(
      context({
        closed: new Map([['2027-02-08', 'Carnaval']]),
        busy: [
          {
            start: Date.parse('2027-02-03T12:00:00Z'),
            end: Date.parse('2027-02-03T13:00:00Z'),
          },
        ],
      }),
      rule(),
      now,
    );

    expect(
      plan.occurrences.map((o) =>
        o.status === 'skipped'
          ? [o.date, skipReasonText(o.reason)]
          : [o.date, 'ok'],
      ),
    ).toEqual([
      ['2027-02-01', 'ok'],
      ['2027-02-03', 'Profissional já tem atendimento'],
      ['2027-02-08', 'Clínica fechada: Carnaval'],
      ['2027-02-10', 'ok'],
      ['2027-02-15', 'ok'],
      ['2027-02-17', 'ok'],
    ]);
    expect(plan.scheduled).toBe(4);
  });

  it('crosses into the next month', () => {
    const plan = planSeries(
      context(),
      rule({ startDate: '2027-01-25', weekdays: [5], sessions: 3 }),
      now,
    );
    expect(plan.occurrences.map((o) => o.date)).toEqual([
      '2027-01-29',
      '2027-02-05',
      '2027-02-12',
    ]);
  });

  it('reports time off and hours outside the working day', () => {
    const away = planSeries(
      context({
        timeOff: [
          {
            start: Date.parse('2027-02-01T00:00:00Z'),
            end: Date.parse('2027-02-02T00:00:00Z'),
            reason: 'Congresso',
          },
        ],
      }),
      rule({ sessions: 1 }),
      now,
    );
    expect(away.occurrences[0]).toMatchObject({
      status: 'skipped',
      reason: { kind: 'time-off', reason: 'Congresso' },
    });

    const late = planSeries(
      context(),
      rule({ startMinutes: 11 * 60 + 30, sessions: 1 }),
      now,
    );
    expect(late.complete).toBe(false);
    expect(late.scheduled).toBe(0);
  });

  it('never offers a time that already passed', () => {
    const plan = planSeries(
      context(),
      rule({ sessions: 1 }),
      new Date('2027-02-01T12:30:00Z'),
    );
    expect(plan.occurrences[0]).toMatchObject({
      date: '2027-02-01',
      status: 'skipped',
      reason: { kind: 'past' },
    });
    expect(plan.occurrences[1]).toMatchObject({
      date: '2027-02-03',
      status: 'scheduled',
    });
  });

  it('fills group capacity but counts its own sessions', () => {
    const busy = [
      {
        start: Date.parse('2027-02-01T12:00:00Z'),
        end: Date.parse('2027-02-01T12:50:00Z'),
      },
    ];
    const plan = planSeries(
      context({ busy, capacity: 2 }),
      rule({ sessions: 1 }),
      now,
    );
    expect(plan.occurrences[0].status).toBe('scheduled');
  });

  it('stops at the span limit when the agenda never opens', () => {
    const plan = planSeries(context({ schedule: new Map() }), rule(), now);
    expect(plan.complete).toBe(false);
    expect(plan.until).toBe('2027-07-30');
    expect(plan.occurrences.length).toBeLessThanOrEqual(
      Math.ceil(MAX_SERIES_SPAN_DAYS / 7) * 2,
    );
  });
});
