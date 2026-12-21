import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Not, Repository } from 'typeorm';
import { Clinic } from '../../entities/clinic.entity';
import { Appointment } from '../../../appointments/entities/appointment.entity';
import { ACTIVE_STATUSES } from '../../../availability/services/availability.service';
import { Professional } from '../../../professionals/entities/professional.entity';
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
      where: {
        id,
        isActive: true,
        ...(!isOwner && { ownerUserId: user.id }),
      },
    });

    if (!clinic) {
      throw new NotFoundException('Clínica não encontrada');
    }

    return clinic;
  }

  async update(id: string, dto: UpdateClinicDto, user: ClinicUser) {
    const clinic = await this.findById(id, user);

    // Only what came: a whole entity would reopen a clinic closed meanwhile.
    // Read again: `save` answers null in the columns it was not given.
    const consent =
      dto.aiEnabled === undefined || dto.aiEnabled === clinic.aiEnabled
        ? {}
        : dto.aiEnabled
          ? { aiEnabledAt: new Date(), aiEnabledBy: user.id }
          : { aiEnabledAt: null, aiEnabledBy: null };
    await this.clinicsRepository.save({ ...dto, ...consent, id: clinic.id });
    return this.findById(id, user);
  }

  /**
   * Closing the clinic is only for who opened it. The whole team loses the
   * access at once, the owner may open another, and the reminders stop. The
   * records stay stored: the law asks for them for years after the last visit.
   */
  async delete(id: string, ownerUserId: string) {
    return this.clinicsRepository.manager.transaction(async (manager) => {
      const clinic = await manager.findOne(Clinic, {
        where: { id, ownerUserId, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!clinic) {
        throw new NotFoundException('Clínica não encontrada');
      }

      const ahead = await manager.count(Appointment, {
        where: {
          clinicId: id,
          status: In(ACTIVE_STATUSES),
          endTime: MoreThan(new Date()),
        },
      });
      if (ahead > 0) {
        // Nobody would be left to cancel them or to tell the patients.
        throw new ConflictException(
          ahead === 1
            ? 'A clínica tem 1 consulta marcada. Cancele antes de fechar.'
            : `A clínica tem ${ahead} consultas marcadas. Cancele antes de fechar.`,
        );
      }

      await manager.update(
        User,
        { clinicId: id, role: Not(UserRole.ADMIN) },
        { clinicId: null as unknown as string, role: UserRole.PATIENT },
      );
      // Admins keep their role, not the link.
      await manager.update(
        User,
        { clinicId: id },
        { clinicId: null as unknown as string },
      );
      await manager.update(Professional, { clinicId: id }, { isActive: false });

      clinic.isActive = false;
      return manager.save(clinic);
    });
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
