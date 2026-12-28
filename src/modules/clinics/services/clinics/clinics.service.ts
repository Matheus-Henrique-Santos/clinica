import {
  BadRequestException,
  ConflictException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, MoreThan, Not, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { Clinic } from '../../entities/clinic.entity';
import { ClinicClosureMember } from '../../entities/clinic-closure-member.entity';
import { CloseClinicDto } from '../../dto/close-clinic.dto';
import { Appointment } from '../../../appointments/entities/appointment.entity';
import { ACTIVE_STATUSES } from '../../../availability/services/availability.service';
import { Professional } from '../../../professionals/entities/professional.entity';
import { User, UserRole } from '../../../auth/entities/user.entity';
import { CreateClinicDto } from '../../dto/create-clinic.dto';
import { UpdateClinicDto } from '../../dto/update-clinic.dto';
import type { AuthenticatedUser } from '../../../../shared/types/authenticated-user';

type ClinicUser = Pick<AuthenticatedUser, 'id' | 'role' | 'clinicId'>;

/** How long the owner has to change their mind. */
export const REOPEN_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The name as typed: spaces around and between words, and case, do not count. */
const sameName = (typed: string, name: string) => {
  const plain = (value: string) =>
    value
      .normalize('NFC')
      .trim()
      .replace(/\s+/g, ' ')
      .toLocaleLowerCase('pt-BR');
  return plain(typed) === plain(name);
};

/** A clinic its owner closed, as the people who were in it see it. */
export interface ClosedClinicNotice {
  id: string;
  name: string;
  closedAt: Date;
  /** Until when the owner can reopen it. */
  reopenUntil: Date;
  /** Only who opened it. */
  canReopen: boolean;
}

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
   * Closing the clinic is only for who opened it, who types its name and
   * their password. The whole team loses the access at once, the owner may
   * open another, and the reminders stop. The records stay stored: the law
   * asks for them for years after the last visit. Who was in the team is kept
   * aside so the owner can reopen it within {@link REOPEN_DAYS} days.
   */
  async close(
    id: string,
    ownerUserId: string,
    dto: CloseClinicDto,
    now = new Date(),
  ) {
    return this.clinicsRepository.manager.transaction(async (manager) => {
      const clinic = await manager.findOne(Clinic, {
        where: { id, ownerUserId, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!clinic) {
        throw new NotFoundException('Clínica não encontrada');
      }
      if (!sameName(dto.name, clinic.name)) {
        throw new BadRequestException({
          statusCode: HttpStatus.BAD_REQUEST,
          error: 'Bad Request',
          code: 'wrong_clinic_name',
          message: 'O nome digitado não é o da clínica',
        });
      }
      const owner = await manager.findOneOrFail(User, {
        where: { id: ownerUserId },
        select: { id: true, password: true },
      });
      // 422, as when changing the password: the session is still good.
      if (!(await bcrypt.compare(dto.password, owner.password))) {
        throw new UnprocessableEntityException({
          statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
          error: 'Unprocessable Entity',
          code: 'wrong_password',
          message: 'A senha não confere',
        });
      }

      const ahead = await manager.count(Appointment, {
        where: {
          clinicId: id,
          status: In(ACTIVE_STATUSES),
          endTime: MoreThan(now),
        },
      });
      if (ahead > 0) {
        // Nobody would be left to cancel them or to tell the patients.
        throw new ConflictException({
          statusCode: HttpStatus.CONFLICT,
          error: 'Conflict',
          code: 'appointments_ahead',
          appointmentsAhead: ahead,
          message:
            ahead === 1
              ? 'A clínica tem 1 consulta marcada. Cancele antes de fechar.'
              : `A clínica tem ${ahead} consultas marcadas. Cancele antes de fechar.`,
        });
      }

      // Who goes out, and as what, before the links are taken.
      await manager.delete(ClinicClosureMember, { clinicId: id });
      await manager.query(
        `INSERT INTO "clinic_closure_members" ("clinicId", "userId", "role", "professionalId")
         SELECT $1::uuid, u."id", u."role",
                (SELECT p."id" FROM "professionals" p
                  WHERE p."clinicId" = $1::text AND p."userId" = u."id"::text AND p."isActive"
                  LIMIT 1)
         FROM "users" u
         WHERE u."clinicId" = $1::text AND u."role" <> 'admin'`,
        [id],
      );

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
      clinic.closedAt = now;
      clinic.closedBy = ownerUserId;
      return manager.save(clinic);
    });
  }

  /**
   * Within {@link REOPEN_DAYS} days, and while the owner has not opened or
   * joined another one. Whoever was in the team gets the same access back,
   * unless they went to another clinic meanwhile: those are counted, not
   * pulled back.
   */
  async reopen(id: string, owner: ClinicUser, now = new Date()) {
    return this.clinicsRepository.manager.transaction(async (manager) => {
      const clinic = await manager.findOne(Clinic, {
        where: {
          id,
          ownerUserId: owner.id,
          isActive: false,
          closedAt: Not(IsNull()),
        },
        lock: { mode: 'pessimistic_write' },
      });
      if (!clinic?.closedAt) {
        throw new NotFoundException('Clínica não encontrada');
      }
      if (now.getTime() - clinic.closedAt.getTime() > REOPEN_DAYS * DAY_MS) {
        throw new ConflictException(
          `O prazo de ${REOPEN_DAYS} dias para reabrir esta clínica terminou.`,
        );
      }

      // Not in another clinic: checked and taken in the same statement.
      const back = await manager.update(
        User,
        { id: owner.id, clinicId: IsNull() },
        {
          clinicId: id,
          ...(owner.role === UserRole.ADMIN
            ? {}
            : { role: UserRole.CLINIC_OWNER }),
        },
      );
      if (!back.affected) {
        throw new ConflictException(
          'Sua conta já está vinculada a uma clínica',
        );
      }

      const members = await manager.find(ClinicClosureMember, {
        where: { clinicId: id },
      });
      let restored = 0;
      for (const member of members.filter((m) => m.userId === owner.id)) {
        await this.reactivate(manager, id, member);
      }
      const team = members.filter((m) => m.userId !== owner.id);
      for (const member of team) {
        // Still out of any clinic and with the access closing left them.
        const { affected } = await manager.update(
          User,
          {
            id: member.userId,
            clinicId: IsNull(),
            role: UserRole.PATIENT,
            isActive: true,
          },
          { clinicId: id, role: member.role },
        );
        if (!affected) continue;
        restored++;
        await this.reactivate(manager, id, member);
      }
      await manager.delete(ClinicClosureMember, { clinicId: id });

      clinic.isActive = true;
      clinic.closedAt = null;
      clinic.closedBy = null;
      const saved = await manager.save(clinic);
      return {
        clinic: saved,
        restored,
        notRestored: team.length - restored,
      };
    });
  }

  /** The professional profile that was on when it closed, if any. */
  private async reactivate(
    manager: EntityManager,
    clinicId: string,
    member: ClinicClosureMember,
  ) {
    if (!member.professionalId) return;
    await manager.update(
      Professional,
      { id: member.professionalId, clinicId },
      { isActive: true },
    );
  }

  /**
   * For someone left without a clinic: the ones closed in the last
   * {@link REOPEN_DAYS} days that they owned or worked in, newest first.
   */
  async closedNotices(
    user: ClinicUser,
    now = new Date(),
  ): Promise<ClosedClinicNotice[]> {
    if (user.clinicId) return [];
    const since = new Date(now.getTime() - REOPEN_DAYS * DAY_MS);
    const rows = await this.clinicsRepository
      .createQueryBuilder('clinic')
      .select([
        'clinic.id',
        'clinic.name',
        'clinic.closedAt',
        'clinic.ownerUserId',
      ])
      .where('NOT clinic.isActive')
      .andWhere('clinic.closedAt > :since', { since })
      .andWhere(
        `(clinic.ownerUserId = :owner OR EXISTS (
           SELECT 1 FROM "clinic_closure_members" m
           WHERE m."clinicId" = clinic.id AND m."userId" = CAST(:member AS uuid)))`,
        { owner: user.id, member: user.id },
      )
      .orderBy('clinic.closedAt', 'DESC')
      .limit(5)
      .getMany();
    return rows.map((clinic) => ({
      id: clinic.id,
      name: clinic.name,
      closedAt: clinic.closedAt!,
      reopenUntil: new Date(clinic.closedAt!.getTime() + REOPEN_DAYS * DAY_MS),
      canReopen: clinic.ownerUserId === user.id,
    }));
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
