import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Clinic } from '../../entities/clinic.entity';
import { User, UserRole } from '../../../auth/entities/user.entity';
import { CreateClinicDto } from '../../dto/create-clinic.dto';
import { UpdateClinicDto } from '../../dto/update-clinic.dto';

@Injectable()
export class ClinicsService {
  constructor(
    @InjectRepository(Clinic)
    private clinicsRepository: Repository<Clinic>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
  ) {}

  async create(dto: CreateClinicDto, ownerUserId: string) {
    const clinic = this.clinicsRepository.create({
      ...dto,
      ownerUserId,
      isPremium: false,
      isActive: true,
    });

    const saved = await this.clinicsRepository.save(clinic);

    await this.usersRepository.update(ownerUserId, {
      clinicId: saved.id,
      role: UserRole.CLINIC_OWNER,
    });

    return saved;
  }

  async findAll(ownerUserId: string) {
    return this.clinicsRepository.find({
      where: { ownerUserId, isActive: true },
    });
  }

  async findById(id: string, ownerUserId: string) {
    const clinic = await this.clinicsRepository.findOne({
      where: { id, ownerUserId },
    });

    if (!clinic) {
      throw new NotFoundException('Clínica não encontrada');
    }

    return clinic;
  }

  async update(id: string, dto: UpdateClinicDto, ownerUserId: string) {
    const clinic = await this.findById(id, ownerUserId);

    Object.assign(clinic, dto);
    return this.clinicsRepository.save(clinic);
  }

  async delete(id: string, ownerUserId: string) {
    const clinic = await this.findById(id, ownerUserId);

    clinic.isActive = false;
    return this.clinicsRepository.save(clinic);
  }

  async getStats(clinicId: string, ownerUserId: string) {
    const clinic = await this.clinicsRepository.findOne({
      where: { id: clinicId, ownerUserId },
    });

    if (!clinic) {
      throw new NotFoundException('Clínica não encontrada');
    }

    return {
      clinicId: clinic.id,
      numberOfRooms: clinic.numberOfRooms,
      numberOfProfessionals: clinic.numberOfProfessionals,
      numberOfPatients: clinic.numberOfPatients,
      isPremium: clinic.isPremium,
    };
  }
}
