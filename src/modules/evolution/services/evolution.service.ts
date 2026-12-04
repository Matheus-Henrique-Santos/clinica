import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Evolution } from '../entities/evolution.entity';
import { CreateEvolutionDto } from '../dto/create-evolution.dto';
import { UpdateEvolutionDto } from '../dto/update-evolution.dto';
import { ClinicReferences } from '../../../shared/tenancy/clinic-references.service';

@Injectable()
export class EvolutionService {
  constructor(
    @InjectRepository(Evolution)
    private evolutionRepository: Repository<Evolution>,
    private references: ClinicReferences,
  ) {}

  async create(dto: CreateEvolutionDto, clinicId: string) {
    await this.assertConsistentReferences(clinicId, dto);

    const evolutionDate = new Date(dto.evolutionDate);

    const evolution = this.evolutionRepository.create({
      ...dto,
      clinicId,
      evolutionDate,
    });

    return this.evolutionRepository.save(evolution);
  }

  async findAll(
    clinicId: string,
    filters?: {
      patientId?: string;
      professionalId?: string;
      appointmentId?: string;
      startDate?: Date;
      endDate?: Date;
    },
  ) {
    let query = this.evolutionRepository.createQueryBuilder('evolution');

    query = query.where('evolution.clinicId = :clinicId', { clinicId });
    query = query.andWhere('evolution.isActive = true');

    if (filters?.patientId) {
      query = query.andWhere('evolution.patientId = :patientId', {
        patientId: filters.patientId,
      });
    }

    if (filters?.professionalId) {
      query = query.andWhere('evolution.professionalId = :professionalId', {
        professionalId: filters.professionalId,
      });
    }

    if (filters?.appointmentId) {
      query = query.andWhere('evolution.appointmentId = :appointmentId', {
        appointmentId: filters.appointmentId,
      });
    }

    if (filters?.startDate && filters?.endDate) {
      query = query.andWhere(
        'evolution.evolutionDate BETWEEN :startDate AND :endDate',
        {
          startDate: filters.startDate,
          endDate: filters.endDate,
        },
      );
    }

    return query.orderBy('evolution.evolutionDate', 'DESC').getMany();
  }

  async findById(id: string, clinicId: string) {
    const evolution = await this.evolutionRepository.findOne({
      where: { id, clinicId, isActive: true },
    });

    if (!evolution) {
      throw new NotFoundException('Evolução não encontrada');
    }

    return evolution;
  }

  async update(id: string, dto: UpdateEvolutionDto, clinicId: string) {
    const evolution = await this.findById(id, clinicId);

    await this.assertConsistentReferences(clinicId, {
      appointmentId: dto.appointmentId ?? evolution.appointmentId,
      patientId: dto.patientId ?? evolution.patientId,
      professionalId: dto.professionalId ?? evolution.professionalId,
    });

    if (dto.evolutionDate) {
      evolution.evolutionDate = new Date(dto.evolutionDate);
    }

    Object.assign(evolution, dto);
    return this.evolutionRepository.save(evolution);
  }

  async delete(id: string, clinicId: string) {
    const evolution = await this.findById(id, clinicId);

    evolution.isActive = false;
    return this.evolutionRepository.save(evolution);
  }

  async findByPatient(patientId: string, clinicId: string) {
    return this.evolutionRepository.find({
      where: { patientId, clinicId, isActive: true },
      order: { evolutionDate: 'DESC' },
    });
  }

  async findByAppointment(appointmentId: string, clinicId: string) {
    return this.evolutionRepository.findOne({
      where: { appointmentId, clinicId, isActive: true },
    });
  }

  /**
   * The appointment must belong to the clinic, and the patient/professional
   * sent in the body must be the ones of that appointment.
   */
  private async assertConsistentReferences(
    clinicId: string,
    refs: { appointmentId: string; patientId: string; professionalId: string },
  ) {
    const appointment = await this.references.appointment(
      clinicId,
      refs.appointmentId,
    );

    if (
      appointment.patientId !== refs.patientId ||
      appointment.professionalId !== refs.professionalId
    ) {
      throw new UnprocessableEntityException(
        'Paciente e profissional devem ser os do agendamento',
      );
    }
  }
}
