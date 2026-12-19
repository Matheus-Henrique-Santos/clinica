import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { AppointmentType } from '../entities/appointment-type.entity';
import {
  CreateAppointmentTypeDto,
  UpdateAppointmentTypeDto,
} from '../dto/appointment-type.dto';

const UNIQUE_VIOLATION = '23505';

/**
 * Types are deactivated, never deleted: past appointments keep pointing at
 * them and reports still read their names.
 */
@Injectable()
export class AppointmentTypesService {
  constructor(
    @InjectRepository(AppointmentType)
    private readonly types: Repository<AppointmentType>,
  ) {}

  list(clinicId: string, includeInactive = false): Promise<AppointmentType[]> {
    return this.types.find({
      where: includeInactive ? { clinicId } : { clinicId, isActive: true },
      order: { name: 'ASC' },
    });
  }

  async create(
    clinicId: string,
    dto: CreateAppointmentTypeDto,
  ): Promise<AppointmentType> {
    const type = this.types.create({
      clinicId,
      name: dto.name,
      durationMinutes: dto.durationMinutes,
      defaultPrice: dto.defaultPrice ?? null,
      isActive: dto.isActive ?? true,
    });
    return this.save(type);
  }

  async update(
    clinicId: string,
    id: string,
    dto: UpdateAppointmentTypeDto,
  ): Promise<AppointmentType> {
    const type = await this.types.findOne({ where: { id, clinicId } });
    if (!type) {
      throw new NotFoundException('Tipo de atendimento não encontrado');
    }
    Object.assign(type, {
      ...(dto.name !== undefined && { name: dto.name }),
      ...(dto.durationMinutes !== undefined && {
        durationMinutes: dto.durationMinutes,
      }),
      ...(dto.defaultPrice !== undefined && {
        defaultPrice: dto.defaultPrice,
      }),
      ...(dto.isActive !== undefined && { isActive: dto.isActive }),
    });
    return this.save(type);
  }

  private async save(type: AppointmentType): Promise<AppointmentType> {
    try {
      return await this.types.save(type);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === UNIQUE_VIOLATION
      ) {
        throw new ConflictException(
          `Já existe um tipo de atendimento chamado "${type.name}"`,
        );
      }
      throw error;
    }
  }
}
