import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  addDays,
  daysBetween,
  parseCalendarDate,
} from '../domain/calendar-date';
import { HolidayType } from '../domain/holiday';
import { ClinicHoliday } from '../entities/clinic-holiday.entity';
import { CreateClinicHolidayDto } from '../dto/create-clinic-holiday.dto';
import { UpdateClinicHolidayDto } from '../dto/update-clinic-holiday.dto';

/** Longest closure a single entry may cover (inclusive days). */
export const MAX_HOLIDAY_SPAN_DAYS = 366;

@Injectable()
export class ClinicHolidaysService {
  constructor(
    @InjectRepository(ClinicHoliday)
    private readonly holidays: Repository<ClinicHoliday>,
  ) {}

  list(clinicId: string): Promise<ClinicHoliday[]> {
    return this.holidays.find({
      where: { clinicId },
      order: { startDate: 'ASC', name: 'ASC' },
    });
  }

  async create(
    clinicId: string,
    dto: CreateClinicHolidayDto,
    userId: string,
  ): Promise<ClinicHoliday> {
    const holiday = this.holidays.create({
      clinicId,
      createdByUserId: userId,
      name: dto.name.trim(),
      type: dto.type,
      startDate: dto.startDate,
      endDate: dto.endDate ?? dto.startDate,
      recurringYearly: dto.recurringYearly ?? false,
    });
    assertConsistent(holiday);
    return this.holidays.save(holiday);
  }

  async update(
    clinicId: string,
    id: string,
    dto: UpdateClinicHolidayDto,
  ): Promise<ClinicHoliday> {
    const holiday = await this.find(clinicId, id);
    const span = daysBetween(holiday.startDate, holiday.endDate);

    Object.assign(holiday, {
      ...(dto.name !== undefined && { name: dto.name.trim() }),
      ...(dto.type !== undefined && { type: dto.type }),
      ...(dto.recurringYearly !== undefined && {
        recurringYearly: dto.recurringYearly,
      }),
    });
    if (dto.startDate !== undefined) {
      holiday.startDate = dto.startDate;
      // Moving the start without a new end shifts the whole period.
      holiday.endDate = dto.endDate ?? addDays(dto.startDate, span);
    } else if (dto.endDate !== undefined) {
      holiday.endDate = dto.endDate;
    }

    assertConsistent(holiday);
    return this.holidays.save(holiday);
  }

  async remove(clinicId: string, id: string): Promise<void> {
    const holiday = await this.find(clinicId, id);
    await this.holidays.remove(holiday);
  }

  private async find(clinicId: string, id: string): Promise<ClinicHoliday> {
    const holiday = await this.holidays.findOne({ where: { id, clinicId } });
    if (!holiday) {
      throw new NotFoundException('Feriado ou bloqueio não encontrado');
    }
    return holiday;
  }
}

function assertConsistent(holiday: ClinicHoliday): void {
  const span = daysBetween(holiday.startDate, holiday.endDate);
  if (span < 0) {
    throw new UnprocessableEntityException(
      'A data final não pode ser anterior à inicial',
    );
  }
  if (span + 1 > MAX_HOLIDAY_SPAN_DAYS) {
    throw new UnprocessableEntityException(
      `Um bloqueio pode cobrir no máximo ${MAX_HOLIDAY_SPAN_DAYS} dias`,
    );
  }
  if (!holiday.recurringYearly) {
    return;
  }
  if (holiday.type === HolidayType.CLOSURE) {
    throw new UnprocessableEntityException(
      'Só feriados estaduais ou municipais podem se repetir todo ano',
    );
  }
  if (span !== 0) {
    throw new UnprocessableEntityException(
      'Feriado anual deve ser de um único dia',
    );
  }
  const { month, day } = parseCalendarDate(holiday.startDate);
  if (month === 2 && day === 29) {
    throw new UnprocessableEntityException(
      '29 de fevereiro não pode ser um feriado anual',
    );
  }
}
