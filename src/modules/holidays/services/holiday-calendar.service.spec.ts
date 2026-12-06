import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Clinic } from '../../clinics/entities/clinic.entity';
import { HolidayType } from '../domain/holiday';
import { ClinicHoliday } from '../entities/clinic-holiday.entity';
import {
  asRepository,
  createRepositoryMock,
  RepositoryMock,
} from '../../../shared/testing/mock-repository';
import { LocalSchedulingAdapter } from '../../scheduling/local-scheduling.adapter';
import { HolidayCalendarService } from './holiday-calendar.service';

const stored = (overrides: Partial<ClinicHoliday>): ClinicHoliday =>
  ({
    id: 'h-1',
    clinicId: 'clinic-a',
    name: 'Bloqueio',
    type: HolidayType.CLOSURE,
    startDate: '2026-12-24',
    endDate: '2026-12-24',
    recurringYearly: false,
    ...overrides,
  }) as ClinicHoliday;

describe('HolidayCalendarService', () => {
  let holidays: RepositoryMock<ClinicHoliday>;
  let clinics: RepositoryMock<Clinic>;
  let service: HolidayCalendarService;

  beforeEach(() => {
    holidays = createRepositoryMock<ClinicHoliday>();
    clinics = createRepositoryMock<Clinic>();
    clinics.findOne.mockResolvedValue({
      id: 'clinic-a',
      observesOptionalHolidays: true,
    });
    service = new HolidayCalendarService(
      asRepository(holidays),
      asRepository(clinics),
      new LocalSchedulingAdapter(),
    );
  });

  it('closes on optional days only when the clinic observes them', async () => {
    const carnival = async () =>
      (await service.between('clinic-a', '2027-02-08', '2027-02-09')).map(
        (d) => [d.type, d.closed],
      );

    expect(await carnival()).toEqual([
      [HolidayType.OPTIONAL, true],
      [HolidayType.OPTIONAL, true],
    ]);

    clinics.findOne.mockResolvedValue({
      id: 'clinic-a',
      observesOptionalHolidays: false,
    });
    expect(await carnival()).toEqual([
      [HolidayType.OPTIONAL, false],
      [HolidayType.OPTIONAL, false],
    ]);
  });

  it('expands closures day by day, clipped to the requested window', async () => {
    holidays.find.mockResolvedValue([
      stored({
        name: 'Recesso',
        startDate: '2026-12-21',
        endDate: '2027-01-08',
      }),
    ]);

    const days = await service.between('clinic-a', '2026-12-30', '2027-01-02');

    expect(days.map((d) => [d.date, d.source, d.name])).toEqual([
      ['2026-12-30', 'clinic', 'Recesso'],
      ['2026-12-31', 'clinic', 'Recesso'],
      ['2027-01-01', 'national', 'Confraternização Universal'],
      ['2027-01-01', 'clinic', 'Recesso'],
      ['2027-01-02', 'clinic', 'Recesso'],
    ]);
    expect(days.every((d) => d.closed)).toBe(true);
  });

  it('repeats yearly holidays from their first year on', async () => {
    holidays.find.mockResolvedValue([
      stored({
        id: 'sp',
        name: 'Revolução Constitucionalista',
        type: HolidayType.STATE,
        startDate: '2027-07-09',
        endDate: '2027-07-09',
        recurringYearly: true,
      }),
    ]);

    const days = await service.between('clinic-a', '2026-07-01', '2027-07-31');

    expect(
      days.filter((d) => d.source === 'clinic').map((d) => d.date),
    ).toEqual(['2027-07-09']);
  });

  it('lists each closed day once', async () => {
    holidays.find.mockResolvedValue([
      stored({ startDate: '2026-12-24', endDate: '2026-12-26' }),
    ]);

    expect(
      await service.closedDates('clinic-a', '2026-12-20', '2026-12-31'),
    ).toEqual(['2026-12-24', '2026-12-25', '2026-12-26']);
  });

  it('only queries stored entries of the same clinic', async () => {
    await service.between('clinic-a', '2026-01-01', '2026-12-31');

    const [{ where }] = holidays.find.mock.calls[0] as [
      { where: { clinicId: string }[] },
    ];
    expect(where.map((w) => w.clinicId)).toEqual(['clinic-a', 'clinic-a']);
  });

  it.each([
    ['2026-02-01', '2026-01-01'],
    ['2026-01-01', '2027-02-05'],
  ])('rejects the range %s → %s', async (from, to) => {
    await expect(service.between('clinic-a', from, to)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('fails for an unknown clinic', async () => {
    clinics.findOne.mockResolvedValue(null);
    await expect(
      service.between('missing', '2026-01-01', '2026-01-31'),
    ).rejects.toThrow(NotFoundException);
  });
});
