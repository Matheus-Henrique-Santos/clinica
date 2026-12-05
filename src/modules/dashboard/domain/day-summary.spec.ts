import { AppointmentStatus as S } from '../../appointments/entities/appointment.entity';
import { attendance, dailyCounts, summarizeStatuses } from './day-summary';

describe('day summary', () => {
  it('splits the day by outcome and leaves cancelled and moved slots off the books', () => {
    expect(
      summarizeStatuses([
        { status: S.PENDING, count: 2 },
        { status: S.CONFIRMED, count: 3 },
        { status: S.COMPLETED, count: 4 },
        { status: S.NO_SHOW, count: 1 },
        { status: S.NO_SHOW_WITHOUT_WARNING, count: 1 },
        { status: S.CANCELLED, count: 2 },
        { status: S.RESCHEDULED, count: 5 },
      ]),
    ).toEqual({
      scheduled: 11,
      pending: 2,
      confirmed: 3,
      completed: 4,
      noShow: 2,
      cancelled: 2,
    });
  });

  it('returns zeros for an empty day', () => {
    expect(summarizeStatuses([])).toEqual({
      scheduled: 0,
      pending: 0,
      confirmed: 0,
      completed: 0,
      noShow: 0,
      cancelled: 0,
    });
  });

  it('computes the no-show rate over finished sessions only', () => {
    expect(
      attendance([
        { status: S.COMPLETED, count: 7 },
        { status: S.NO_SHOW, count: 2 },
        { status: S.NO_SHOW_WITHOUT_WARNING, count: 1 },
        { status: S.PENDING, count: 9 },
        { status: S.CANCELLED, count: 4 },
      ]),
    ).toEqual({ attended: 7, missed: 3, noShowRate: 0.3 });
  });

  it('has no rate when nothing has finished yet', () => {
    expect(
      attendance([{ status: S.CONFIRMED, count: 3 }]).noShowRate,
    ).toBeNull();
  });

  it('zero-fills the week and crosses the month boundary', () => {
    expect(
      dailyCounts('2027-01-30', 4, [
        '2027-01-30',
        '2027-02-01',
        '2027-02-01',
        '2027-03-01',
      ]),
    ).toEqual([
      { date: '2027-01-30', count: 1 },
      { date: '2027-01-31', count: 0 },
      { date: '2027-02-01', count: 2 },
      { date: '2027-02-02', count: 0 },
    ]);
  });
});
