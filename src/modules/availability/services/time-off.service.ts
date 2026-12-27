import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, LessThan, MoreThan, Repository } from 'typeorm';
import { Appointment } from '../../appointments/entities/appointment.entity';
import { UserRole } from '../../auth/entities/user.entity';
import { Clinic } from '../../clinics/entities/clinic.entity';
import { addDays } from '../../holidays/domain/calendar-date';
import { ClinicReferences } from '../../../shared/tenancy/clinic-references.service';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { zonedInstant } from '../domain/zoned-time';
import { CreateTimeOffDto, TimeOffRangeQuery } from '../dto/time-off.dto';
import { ProfessionalTimeOff } from '../entities/professional-time-off.entity';
import {
  ACTIVE_STATUSES,
  lockProfessionalAgenda,
} from './availability.service';

/** Longest single absence (vacation, leave) that one entry may cover. */
export const MAX_TIME_OFF_DAYS = 366;

const SCHEDULERS: readonly UserRole[] = [
  UserRole.ADMIN,
  UserRole.CLINIC_OWNER,
  UserRole.RECEPTIONIST,
];

export type TimeOffWithConflicts = ProfessionalTimeOff & {
  /** Active appointments inside the period that now need rescheduling. */
  conflictingAppointments: number;
  /** The earliest of them, null when there is none. */
  firstConflict: { id: string; startTime: string } | null;
};

@Injectable()
export class TimeOffService {
  constructor(
    @InjectRepository(ProfessionalTimeOff)
    private readonly timeOff: Repository<ProfessionalTimeOff>,
    @InjectRepository(Clinic)
    private readonly clinics: Repository<Clinic>,
    private readonly references: ClinicReferences,
    private readonly dataSource: DataSource,
  ) {}

  async list(
    clinicId: string,
    professionalId: string,
    range: TimeOffRangeQuery,
  ): Promise<ProfessionalTimeOff[]> {
    await this.references.professional(clinicId, professionalId);
    const clinic = await this.clinics.findOneByOrFail({ id: clinicId });

    return this.timeOff.find({
      where: {
        clinicId,
        professionalId,
        ...(range.to && {
          startsAt: LessThan(
            zonedInstant(addDays(range.to, 1), 0, clinic.timeZone),
          ),
        }),
        ...(range.from && {
          endsAt: MoreThan(zonedInstant(range.from, 0, clinic.timeZone)),
        }),
      },
      order: { startsAt: 'ASC' },
    });
  }

  async create(
    clinicId: string,
    professionalId: string,
    dto: CreateTimeOffDto,
    user: AuthenticatedUser,
  ): Promise<TimeOffWithConflicts> {
    const professional = await this.references.professional(
      clinicId,
      professionalId,
    );
    assertMayManage(user, professional.userId);

    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (endsAt <= startsAt) {
      throw new BadRequestException('O fim da ausência deve ser após o início');
    }
    if (
      endsAt.getTime() - startsAt.getTime() >
      MAX_TIME_OFF_DAYS * 86_400_000
    ) {
      throw new BadRequestException(
        `Uma ausência pode cobrir no máximo ${MAX_TIME_OFF_DAYS} dias`,
      );
    }

    // Same lock as bookings: no appointment can slip in between saving the
    // absence and counting what it overlaps.
    return this.dataSource.transaction(async (manager) => {
      await lockProfessionalAgenda(manager, professionalId);
      const saved = await manager.save(
        manager.create(ProfessionalTimeOff, {
          clinicId,
          professionalId,
          startsAt,
          endsAt,
          reason: dto.reason,
          createdByUserId: user.id,
        }),
      );

      const overlapping = {
        clinicId,
        professionalId,
        status: In(ACTIVE_STATUSES),
        startTime: LessThan(endsAt),
        endTime: MoreThan(startsAt),
      };
      const conflictingAppointments = await manager.count(Appointment, {
        where: overlapping,
      });
      // The first of them, for the notice to open the agenda on its day.
      const first =
        conflictingAppointments === 0
          ? null
          : await manager.findOne(Appointment, {
              where: overlapping,
              select: { id: true, startTime: true },
              order: { startTime: 'ASC', id: 'ASC' },
            });

      return {
        ...saved,
        conflictingAppointments,
        firstConflict: first
          ? { id: first.id, startTime: first.startTime.toISOString() }
          : null,
      };
    });
  }

  async remove(
    clinicId: string,
    professionalId: string,
    id: string,
    user: AuthenticatedUser,
  ): Promise<void> {
    const professional = await this.references.professional(
      clinicId,
      professionalId,
    );
    assertMayManage(user, professional.userId);

    const entry = await this.timeOff.findOne({
      where: { id, clinicId, professionalId },
    });
    if (!entry) {
      throw new NotFoundException('Ausência não encontrada');
    }
    await this.timeOff.remove(entry);
  }
}

/** Owner and reception manage everyone's absences; a professional, their own. */
function assertMayManage(user: AuthenticatedUser, professionalUserId: string) {
  if (SCHEDULERS.includes(user.role) || user.id === professionalUserId) {
    return;
  }
  throw new ForbiddenException(
    'Só a recepção, o dono da clínica ou o próprio profissional podem alterar ausências',
  );
}
