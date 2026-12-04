import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { HolidayType } from '../domain/holiday';
import { ClinicHoliday } from '../entities/clinic-holiday.entity';
import {
  asRepository,
  createRepositoryMock,
  RepositoryMock,
} from '../../../shared/testing/mock-repository';
import { ClinicHolidaysService } from './clinic-holidays.service';

describe('ClinicHolidaysService', () => {
  let holidays: RepositoryMock<ClinicHoliday>;
  let service: ClinicHolidaysService;

  beforeEach(() => {
    holidays = createRepositoryMock<ClinicHoliday>();
    service = new ClinicHolidaysService(asRepository(holidays));
  });

  it('creates a single-day entry in the caller clinic', async () => {
    const saved = await service.create(
      'clinic-a',
      {
        name: '  Aniversário da cidade ',
        type: HolidayType.MUNICIPAL,
        startDate: '2027-01-25',
        recurringYearly: true,
      },
      'user-1',
    );

    expect(saved).toMatchObject({
      clinicId: 'clinic-a',
      createdByUserId: 'user-1',
      name: 'Aniversário da cidade',
      startDate: '2027-01-25',
      endDate: '2027-01-25',
      recurringYearly: true,
    });
  });

  it.each([
    [
      'end before start',
      {
        type: HolidayType.CLOSURE,
        startDate: '2027-01-10',
        endDate: '2027-01-09',
      },
    ],
    [
      'more than a year',
      {
        type: HolidayType.CLOSURE,
        startDate: '2027-01-01',
        endDate: '2028-01-02',
      },
    ],
    [
      'a recurring closure',
      {
        type: HolidayType.CLOSURE,
        startDate: '2027-12-24',
        recurringYearly: true,
      },
    ],
    [
      'a recurring range',
      {
        type: HolidayType.STATE,
        startDate: '2027-07-09',
        endDate: '2027-07-10',
        recurringYearly: true,
      },
    ],
    [
      'a recurring February 29',
      {
        type: HolidayType.MUNICIPAL,
        startDate: '2028-02-29',
        recurringYearly: true,
      },
    ],
  ] as const)('rejects %s', async (_case, input) => {
    await expect(
      service.create('clinic-a', { name: 'X', ...input }, 'user-1'),
    ).rejects.toThrow(UnprocessableEntityException);
    expect(holidays.save).not.toHaveBeenCalled();
  });

  it('shifts the whole period when only the start moves', async () => {
    holidays.findOne.mockResolvedValue({
      id: 'h-1',
      clinicId: 'clinic-a',
      type: HolidayType.CLOSURE,
      startDate: '2027-01-04',
      endDate: '2027-01-08',
      recurringYearly: false,
    });

    const updated = await service.update('clinic-a', 'h-1', {
      startDate: '2027-01-11',
    });

    expect(updated).toMatchObject({
      startDate: '2027-01-11',
      endDate: '2027-01-15',
    });
  });

  it('hides entries of other clinics', async () => {
    await expect(
      service.update('clinic-a', 'h-of-b', { name: 'Y' }),
    ).rejects.toThrow(NotFoundException);
    await expect(service.remove('clinic-a', 'h-of-b')).rejects.toThrow(
      NotFoundException,
    );
    expect(holidays.findOne).toHaveBeenCalledWith({
      where: { id: 'h-of-b', clinicId: 'clinic-a' },
    });
  });
});
