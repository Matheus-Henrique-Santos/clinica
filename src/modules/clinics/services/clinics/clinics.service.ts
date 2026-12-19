import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Clinic } from '../../entities/clinic.entity';
import { User, UserRole } from '../../../auth/entities/user.entity';
import { CreateClinicDto } from '../../dto/create-clinic.dto';
import { UpdateClinicDto } from '../../dto/update-clinic.dto';
import type { AuthenticatedUser } from '../../../../shared/types/authenticated-user';

type ClinicUser = Pick<AuthenticatedUser, 'id' | 'role' | 'clinicId'>;

@Injectable()
export class ClinicsService {
  constructor(
    @InjectRepository(Clinic)
    private clinicsRepository: Repository<Clinic>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
  ) {}

  /**
   * Only an account that is not yet part of a clinic can open one: otherwise
   * a receptionist or professional could leave their clinic and promote
   * themselves to owner in a single request. Admins keep their role.
   */
  async create(dto: CreateClinicDto, owner: AuthenticatedUser) {
    if (owner.clinicId) {
      throw new ConflictException('Sua conta já está vinculada a uma clínica');
    }

    const clinic = this.clinicsRepository.create({
      ...dto,
      ownerUserId: owner.id,
      isPremium: false,
      isActive: true,
    });

    const saved = await this.clinicsRepository.save(clinic);

    await this.usersRepository.update(owner.id, {
      clinicId: saved.id,
      ...(owner.role === UserRole.ADMIN ? {} : { role: UserRole.CLINIC_OWNER }),
    });

    return saved;
  }

  async findAll(ownerUserId: string) {
    return this.clinicsRepository.find({
      where: { ownerUserId, isActive: true },
    });
  }

  /**
   * For whoever opened the clinic and for its other owners: like everywhere
   * else, what counts is the role inside the clinic.
   */
  async findById(id: string, user: ClinicUser) {
    const isOwner = user.role === UserRole.CLINIC_OWNER && user.clinicId === id;
    const clinic = await this.clinicsRepository.findOne({
      where: isOwner ? { id } : { id, ownerUserId: user.id },
    });

    if (!clinic) {
      throw new NotFoundException('Clínica não encontrada');
    }

    return clinic;
  }

  async update(id: string, dto: UpdateClinicDto, user: ClinicUser) {
    const clinic = await this.findById(id, user);

    Object.assign(clinic, dto);
    return this.clinicsRepository.save(clinic);
  }

  /** Closing the clinic is only for who opened it. */
  async delete(id: string, ownerUserId: string) {
    const clinic = await this.clinicsRepository.findOne({
      where: { id, ownerUserId },
    });
    if (!clinic) {
      throw new NotFoundException('Clínica não encontrada');
    }

    clinic.isActive = false;
    return this.clinicsRepository.save(clinic);
  }

  async getStats(clinicId: string, user: ClinicUser) {
    const clinic = await this.findById(clinicId, user);

    return {
      clinicId: clinic.id,
      numberOfRooms: clinic.numberOfRooms,
      numberOfProfessionals: clinic.numberOfProfessionals,
      numberOfPatients: clinic.numberOfPatients,
      isPremium: clinic.isPremium,
    };
  }
}
