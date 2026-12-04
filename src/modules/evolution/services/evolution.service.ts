import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Evolution } from '../entities/evolution.entity';
import { CreateEvolutionDto } from '../dto/create-evolution.dto';
import { UpdateEvolutionDto } from '../dto/update-evolution.dto';

@Injectable()
export class EvolutionService {
  constructor(
    @InjectRepository(Evolution)
    private evolutionRepository: Repository<Evolution>,
  ) {}

  async create(dto: CreateEvolutionDto, clinicId: string) {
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
}
