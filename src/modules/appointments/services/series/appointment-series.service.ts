import { UserRole } from '../../../auth/entities/user.entity';
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, MoreThanOrEqual } from 'typeorm';
import { addDays } from '../../../holidays/domain/calendar-date';
import { bookingViolation } from '../../../availability/domain/booking-rules';
import {
  planSeries,
  SeriesPlan,
  seriesHorizon,
  SeriesRule,
  skipReasonText,
} from '../../../availability/domain/series';
import { minutesOfDay } from '../../../availability/domain/time-of-day';
import {
  wallClock,
  zonedInstant,
} from '../../../availability/domain/zoned-time';
import {
  ACTIVE_STATUSES,
  AvailabilityService,
  lockProfessionalAgenda,
} from '../../../availability/services/availability.service';
import { Clinic } from '../../../clinics/entities/clinic.entity';
import { PatientNotices } from '../../../notifications/services/patient-notices.service';
import { AppointmentsService } from '../appointments/appointments.service';
import { ClinicReferences } from '../../../../shared/tenancy/clinic-references.service';
import {
  SCHEDULING_PORT,
  type SchedulingPort,
} from '../../../scheduling/scheduling.port';
import {
  CreateSeriesDto,
  RescheduleSeriesDto,
  SeriesFollowingDto,
  SeriesRuleDto,
} from '../../dto/appointment-series.dto';
import { AppointmentStatusChange } from '../../entities/appointment-status-change.entity';
import { AppointmentSeries } from '../../entities/appointment-series.entity';
import {
  Appointment,
  AppointmentStatus,
} from '../../entities/appointment.entity';

export interface SeriesPreview {
  durationMinutes: number;
  scheduled: number;
  complete: boolean;
  until: string;
  occurrences: Array<{
    date: string;
    start: string;
    end: string;
    status: 'scheduled' | 'skipped';
    reason?: string;
  }>;
}

/**
 * Packages of sessions: preview, booking all at once, and changing or
 * cancelling the remaining sessions. Every write runs under the
 * professional's agenda lock and uses the same rules as a single booking.
 */
@Injectable()
export class AppointmentSeriesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly availability: AvailabilityService,
    private readonly references: ClinicReferences,
    private readonly appointments: AppointmentsService,
    private readonly notices: PatientNotices,
    @Inject(SCHEDULING_PORT) private readonly scheduling: SchedulingPort,
  ) {}

  async preview(
    clinicId: string,
    dto: SeriesRuleDto,
    now = new Date(),
  ): Promise<SeriesPreview> {
    await this.checkReferences(clinicId, dto);
    const { plan, durationMinutes } = await this.plan(
      this.dataSource.manager,
      clinicId,
      dto,
      now,
    );
    return toPreview(plan, durationMinutes);
  }

  async create(
    clinicId: string,
    dto: CreateSeriesDto,
    userId: string,
    now = new Date(),
  ) {
    await this.checkReferences(clinicId, dto);

    return this.dataSource.transaction(async (manager) => {
      await this.references.holdClinic(manager, clinicId);
      if (dto.patientId) {
        await this.references.holdPatient(manager, clinicId, dto.patientId);
      }
      await lockProfessionalAgenda(manager, dto.professionalId);
      const { plan, durationMinutes } = await this.plan(
        manager,
        clinicId,
        dto,
        now,
      );
      const planned = plan.occurrences.filter((o) => o.status === 'scheduled');

      const expected = dto.expectedStarts.map((s) => new Date(s).getTime());
      const unchanged =
        expected.length === planned.length &&
        planned.every((o, i) => o.start.getTime() === expected[i]);
      if (!unchanged) {
        throw new ConflictException(
          'A agenda mudou desde a prévia. Gere a prévia de novo e confirme.',
        );
      }

      const series = await manager.save(
        manager.create(AppointmentSeries, {
          clinicId,
          professionalId: dto.professionalId,
          patientId: dto.patientId ?? null,
          appointmentTypeId: dto.appointmentTypeId ?? null,
          weekdays: [...dto.weekdays].sort(),
          startTime: dto.startTime,
          durationMinutes,
          sessions: dto.sessions,
          startDate: dto.startDate,
          notes: dto.notes ?? null,
          createdBy: userId,
        }),
      );

      const appointments = await manager.save(
        planned.map((o) =>
          manager.create(Appointment, {
            clinicId,
            professionalId: dto.professionalId,
            patientId: dto.patientId,
            appointmentTypeId: dto.appointmentTypeId ?? null,
            startTime: o.start,
            endTime: o.end,
            notes: dto.notes,
            value: dto.value ?? null,
            status: AppointmentStatus.PENDING,
            seriesId: series.id,
          }),
        ),
      );

      await this.scheduling.reserve(
        manager,
        clinicId,
        appointments.map((a) => ({
          appointmentId: a.id,
          professionalId: a.professionalId,
          start: a.startTime,
          end: a.endTime,
        })),
      );

      return {
        series,
        appointments,
        complete: plan.complete,
        skipped: toPreview(plan, durationMinutes).occurrences.filter(
          (o) => o.status === 'skipped',
        ),
      };
    });
  }

  async findOne(clinicId: string, id: string) {
    const series = await this.dataSource.manager.findOne(AppointmentSeries, {
      where: { id, clinicId },
    });
    if (!series) {
      throw new NotFoundException('Pacote não encontrado');
    }
    const appointments = await this.dataSource.manager.find(Appointment, {
      where: { clinicId, seriesId: id },
      order: { startTime: 'ASC' },
    });
    return { ...series, appointments };
  }

  /**
   * Cancels the given session and every later open one of the package and
   * tells the patient once (not one e-mail per session).
   */
  async cancelFollowing(
    clinicId: string,
    id: string,
    dto: SeriesFollowingDto,
    actor?: { id: string; role: UserRole },
    now = new Date(),
  ) {
    const { following } = await this.dataSource.transaction(async (manager) => {
      const found = await this.following(manager, clinicId, id, dto, now);
      if (
        actor?.role === UserRole.PROFESSIONAL &&
        found.following.some(
          (a) => a.professionalId !== found.series.professionalId,
        )
      ) {
        throw new UnprocessableEntityException(
          'Há sessões deste pacote com outro profissional. Cancele as suas uma a uma ou peça à recepção.',
        );
      }
      if (found.following.length > 0) {
        await manager.update(
          Appointment,
          { id: In(found.following.map((a) => a.id)), clinicId },
          { status: AppointmentStatus.CANCELLED },
        );
        await manager.insert(
          AppointmentStatusChange,
          found.following.map((a) => ({
            clinicId,
            appointmentId: a.id,
            fromStatus: a.status,
            toStatus: AppointmentStatus.CANCELLED,
            userId: actor?.id ?? null,
          })),
        );
      }
      return found;
    });

    // After the commit, so a failure in a later session never leaves the
    // earlier ones freed in the shared agenda and still booked here.
    if (following.length > 0) {
      await this.scheduling.release(
        this.dataSource.manager,
        clinicId,
        following.map((a) => a.id),
      );
    }

    if (following.length > 0) {
      await this.notices.cancelled(following[0], following.length);
    }
    return { cancelled: following.length };
  }

  /**
   * Moves the given session and every later open one to a new local time on
   * the same days. All or nothing: if one does not fit, none moves and the
   * dates that failed are listed.
   */
  async rescheduleFollowing(
    clinicId: string,
    id: string,
    dto: RescheduleSeriesDto,
    now = new Date(),
  ) {
    return this.dataSource.transaction(async (manager) => {
      const { series, following } = await this.following(
        manager,
        clinicId,
        id,
        dto,
        now,
      );
      if (following.length === 0) {
        return { moved: 0 };
      }
      // Only the package professional's agenda is locked and checked here.
      if (following.some((a) => a.professionalId !== series.professionalId)) {
        throw new UnprocessableEntityException(
          'Há sessões deste pacote com outro profissional. Remarque essas sessões individualmente.',
        );
      }

      const timeZone = await this.timeZone(manager, clinicId);
      const minutes = minutesOfDay(dto.startTime);
      const moves = following.map((a) => {
        const { date } = wallClock(a.startTime, timeZone);
        const start = zonedInstant(date, minutes, timeZone);
        const duration = a.endTime.getTime() - a.startTime.getTime();
        return {
          appointment: a,
          date,
          start,
          end: new Date(start.getTime() + duration),
        };
      });

      const context = await this.availability.contextFor(
        manager,
        clinicId,
        series.professionalId,
        {
          from: moves[0].date,
          // One day of margin: a late session may run past midnight.
          to: addDays(moves[moves.length - 1].date, 1),
          excludeAppointmentIds: following.map((a) => a.id),
        },
      );

      const busy = [...context.busy];
      const refused: string[] = [];
      for (const move of moves) {
        const slot = { start: move.start.getTime(), end: move.end.getTime() };
        const violation =
          slot.start < now.getTime()
            ? ({ kind: 'past' } as const)
            : bookingViolation({ ...context, busy }, slot);
        if (violation) {
          const [y, m, d] = move.date.split('-');
          refused.push(`${d}/${m}/${y}: ${skipReasonText(violation)}`);
        } else {
          busy.push(slot);
        }
      }
      if (refused.length > 0) {
        throw new ConflictException({
          message: `Nenhuma sessão foi remarcada. Não cabem no novo horário: ${refused.join('; ')}`,
          refused,
        });
      }

      for (const move of moves) {
        await this.appointments.assertRoomFree(
          manager,
          clinicId,
          move.appointment.roomId,
          { startTime: move.start, endTime: move.end },
          move.appointment.id,
        );
      }
      await this.scheduling.move(
        manager,
        clinicId,
        moves.map((move) => ({
          appointmentId: move.appointment.id,
          professionalId: series.professionalId,
          start: move.start,
          end: move.end,
        })),
      );
      for (const move of moves) {
        await manager.update(
          Appointment,
          { id: move.appointment.id, clinicId },
          { startTime: move.start, endTime: move.end },
        );
      }
      // The rule now describes the remaining sessions.
      await manager.update(
        AppointmentSeries,
        { id: series.id, clinicId },
        { startTime: dto.startTime },
      );
      return { moved: moves.length };
    });
  }

  private async plan(
    manager: EntityManager,
    clinicId: string,
    dto: SeriesRuleDto,
    now: Date,
  ): Promise<{ plan: SeriesPlan; durationMinutes: number }> {
    const durationMinutes = await this.availability.durationFor(
      manager,
      clinicId,
      dto,
    );
    const rule: SeriesRule = {
      startDate: dto.startDate,
      weekdays: dto.weekdays,
      startMinutes: minutesOfDay(dto.startTime),
      durationMinutes,
      sessions: dto.sessions,
    };
    // One day of margin: a late session may end after midnight UTC.
    const context = await this.availability.contextFor(
      manager,
      clinicId,
      dto.professionalId,
      { from: rule.startDate, to: addDays(seriesHorizon(rule), 1) },
    );
    return { plan: planSeries(context, rule, now), durationMinutes };
  }

  private async following(
    manager: EntityManager,
    clinicId: string,
    id: string,
    dto: SeriesFollowingDto,
    now: Date,
  ) {
    const series = await manager.findOne(AppointmentSeries, {
      where: { id, clinicId },
    });
    if (!series) {
      throw new NotFoundException('Pacote não encontrado');
    }
    // Agenda lock before row locks, in the same order as a single move.
    await lockProfessionalAgenda(manager, series.professionalId);
    const from = await manager.findOne(Appointment, {
      where: { id: dto.fromAppointmentId, clinicId, seriesId: id },
    });
    if (!from) {
      throw new UnprocessableEntityException(
        'A sessão informada não pertence a este pacote',
      );
    }
    const following = await manager.find(Appointment, {
      where: {
        clinicId,
        seriesId: id,
        // Sessions already started are history, not "following".
        startTime: MoreThanOrEqual(from.startTime > now ? from.startTime : now),
        status: In(ACTIVE_STATUSES),
      },
      order: { startTime: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    return { series, following };
  }

  private async checkReferences(clinicId: string, dto: SeriesRuleDto) {
    await this.references.professional(clinicId, dto.professionalId);
    if (dto.patientId) {
      await this.references.patient(clinicId, dto.patientId);
    }
  }

  private async timeZone(manager: EntityManager, clinicId: string) {
    const clinic = await manager.findOneOrFail(Clinic, {
      where: { id: clinicId },
      select: { id: true, timeZone: true },
    });
    return clinic.timeZone;
  }
}

function toPreview(plan: SeriesPlan, durationMinutes: number): SeriesPreview {
  return {
    durationMinutes,
    scheduled: plan.scheduled,
    complete: plan.complete,
    until: plan.until,
    occurrences: plan.occurrences.map((o) => ({
      date: o.date,
      start: o.start.toISOString(),
      end: o.end.toISOString(),
      status: o.status,
      ...(o.status === 'skipped' && { reason: skipReasonText(o.reason) }),
    })),
  };
}
