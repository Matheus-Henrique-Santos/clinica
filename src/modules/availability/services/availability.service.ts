import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  Brackets,
  DataSource,
  EntityManager,
  LessThan,
  MoreThan,
} from 'typeorm';
import {
  Appointment,
  AppointmentStatus,
} from '../../appointments/entities/appointment.entity';
import { Clinic } from '../../clinics/entities/clinic.entity';
import { addDays, CalendarDate } from '../../holidays/domain/calendar-date';
import { HolidayCalendarService } from '../../holidays/services/holiday-calendar.service';
import { Professional } from '../../professionals/entities/professional.entity';
import {
  AvailabilityContext,
  BookingViolation,
  bookingViolation,
  workingWindows,
} from '../domain/booking-rules';
import { freeSlots, Interval } from '../domain/slots';
import { formatTimeOfDay } from '../domain/time-of-day';
import { weeklySchedule } from '../domain/weekly-schedule';
import { wallClock, zonedInstant } from '../domain/zoned-time';
import { AppointmentType } from '../entities/appointment-type.entity';
import { ProfessionalTimeOff } from '../entities/professional-time-off.entity';

/** Statuses that hold a place in the agenda. */
export const ACTIVE_STATUSES = [
  AppointmentStatus.PENDING,
  AppointmentStatus.CONFIRMED,
];

/**
 * What takes the professional's and the room's time: a session that happened
 * did too. One marked as done ahead of time, which cannot be undone, does not
 * lock its hour.
 */
export function takesPlace(alias: string): Brackets {
  return new Brackets((qb) =>
    qb
      .where(`${alias}.status IN (:...active)`, { active: ACTIVE_STATUSES })
      .orWhere(
        `(${alias}.status = :completed AND ${alias}.startTime <= :now)`,
        { completed: AppointmentStatus.COMPLETED, now: new Date() },
      ),
  );
}

export const MAX_SEARCH_DAYS = 60;
export const DEFAULT_DURATION_MINUTES = 60;

export interface AvailabilityQuery {
  professionalId: string;
  from?: CalendarDate;
  days?: number;
  durationMinutes?: number;
  appointmentTypeId?: string;
  stepMinutes?: number;
  limit?: number;
}

export interface AvailableSlot {
  start: string;
  end: string;
  date: CalendarDate;
  time: string;
  remaining: number;
}

export interface AvailabilityResult {
  professionalId: string;
  timeZone: string;
  from: CalendarDate;
  to: CalendarDate;
  durationMinutes: number;
  capacity: number;
  scheduleConfigured: boolean;
  slots: AvailableSlot[];
}

export interface Booking {
  professionalId: string;
  start: Date;
  end: Date;
  excludeAppointmentId?: string;
}

/**
 * Transaction-scoped lock that serialises every change to one
 * professional's agenda (bookings, moves, time off).
 */
export async function lockProfessionalAgenda(
  manager: EntityManager,
  professionalId: string,
): Promise<void> {
  await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
    `professional:${professionalId}`,
  ]);
}

/**
 * Answers "when can this professional see a patient?" and guards every
 * booking against the same rules: clinic closed days, working hours, time
 * off and simultaneous-appointment capacity.
 */
@Injectable()
export class AvailabilityService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly calendar: HolidayCalendarService,
  ) {}

  async search(
    clinicId: string,
    query: AvailabilityQuery,
    now: Date = new Date(),
  ): Promise<AvailabilityResult> {
    const manager = this.dataSource.manager;
    const timeZone = await this.timeZone(manager, clinicId);
    const professional = await this.professional(
      manager,
      clinicId,
      query.professionalId,
    );
    const durationMinutes = await this.duration(manager, clinicId, query);

    const from = query.from ?? wallClock(now, timeZone).date;
    const days = query.days ?? MAX_SEARCH_DAYS;
    if (days < 1 || days > MAX_SEARCH_DAYS) {
      throw new BadRequestException(
        `Busque entre 1 e ${MAX_SEARCH_DAYS} dias por vez`,
      );
    }
    const to = addDays(from, days - 1);

    const context = await this.context(manager, clinicId, professional, {
      timeZone,
      from,
      to,
    });

    const slots = freeSlots({
      windows: workingWindows(context, from, to),
      busy: context.busy,
      blocked: context.timeOff,
      capacity: context.capacity,
      durationMs: durationMinutes * 60_000,
      stepMs: (query.stepMinutes ?? 30) * 60_000,
      notBefore: now.getTime(),
      limit: query.limit ?? 20,
    });

    return {
      professionalId: professional.id,
      timeZone,
      from,
      to,
      durationMinutes,
      capacity: context.capacity,
      scheduleConfigured: context.schedule !== null,
      slots: slots.map((slot) => {
        const local = wallClock(new Date(slot.start), timeZone);
        return {
          start: new Date(slot.start).toISOString(),
          end: new Date(slot.end).toISOString(),
          date: local.date,
          time: formatTimeOfDay(local.minutes),
          remaining: slot.remaining,
        };
      }),
    };
  }

  /**
   * Must run inside the transaction that saves the appointment. A
   * transaction-scoped advisory lock per professional serialises concurrent
   * bookings, so two requests can never both take the last place.
   */
  async assertBookable(
    manager: EntityManager,
    clinicId: string,
    booking: Booking,
  ): Promise<void> {
    await lockProfessionalAgenda(manager, booking.professionalId);

    const timeZone = await this.timeZone(manager, clinicId);
    const professional = await this.professional(
      manager,
      clinicId,
      booking.professionalId,
    );
    const slot = { start: booking.start.getTime(), end: booking.end.getTime() };
    const from = wallClock(booking.start, timeZone).date;
    const to = wallClock(new Date(slot.end - 1), timeZone).date;

    const context = await this.context(manager, clinicId, professional, {
      timeZone,
      from,
      to,
      excludeAppointmentIds: booking.excludeAppointmentId
        ? [booking.excludeAppointmentId]
        : [],
    });

    const violation = bookingViolation(context, slot);
    if (violation) {
      throw toHttpError(violation);
    }
  }

  /**
   * Rules for one professional over [from, to] (clinic's local dates), for
   * callers that book several sessions at once. Call inside the booking
   * transaction after {@link lockProfessionalAgenda}.
   */
  async contextFor(
    manager: EntityManager,
    clinicId: string,
    professionalId: string,
    period: {
      from: CalendarDate;
      to: CalendarDate;
      excludeAppointmentIds?: string[];
    },
  ): Promise<AvailabilityContext> {
    const timeZone = await this.timeZone(manager, clinicId);
    const professional = await this.professional(
      manager,
      clinicId,
      professionalId,
    );
    return this.context(manager, clinicId, professional, {
      ...period,
      timeZone,
    });
  }

  /** Session length from an appointment type or an explicit duration. */
  async durationFor(
    manager: EntityManager,
    clinicId: string,
    query: Pick<AvailabilityQuery, 'appointmentTypeId' | 'durationMinutes'>,
  ): Promise<number> {
    return this.duration(manager, clinicId, query as AvailabilityQuery);
  }

  private async context(
    manager: EntityManager,
    clinicId: string,
    professional: Professional,
    period: {
      timeZone: string;
      from: CalendarDate;
      to: CalendarDate;
      excludeAppointmentIds?: string[];
    },
  ): Promise<AvailabilityContext> {
    const { timeZone, from, to } = period;
    const rangeStart = zonedInstant(from, 0, timeZone);
    const rangeEnd = zonedInstant(addDays(to, 1), 0, timeZone);

    const holidays = await this.calendar.between(clinicId, from, to);
    const closed = new Map<CalendarDate, string>();
    for (const day of holidays) {
      if (day.closed && !closed.has(day.date)) {
        closed.set(day.date, day.name);
      }
    }

    const timeOff = await manager.find(ProfessionalTimeOff, {
      where: {
        clinicId,
        professionalId: professional.id,
        startsAt: LessThan(rangeEnd),
        endsAt: MoreThan(rangeStart),
      },
    });

    const busyQuery = manager
      .createQueryBuilder(Appointment, 'a')
      .select(['a.id', 'a.startTime', 'a.endTime'])
      .where('a.clinicId = :clinicId', { clinicId })
      .andWhere('a.professionalId = :professionalId', {
        professionalId: professional.id,
      })
      .andWhere(takesPlace('a'))
      .andWhere(
        new Brackets((qb) =>
          qb
            .where('a.startTime < :rangeEnd', { rangeEnd })
            .andWhere('a.endTime > :rangeStart', { rangeStart }),
        ),
      );
    if (period.excludeAppointmentIds?.length) {
      busyQuery.andWhere('a.id NOT IN (:...excludeIds)', {
        excludeIds: period.excludeAppointmentIds,
      });
    }
    const busy = await busyQuery.getMany();

    return {
      timeZone,
      schedule: weeklySchedule(professional),
      closed,
      timeOff: timeOff.map((t) => ({
        start: t.startsAt.getTime(),
        end: t.endsAt.getTime(),
        reason: t.reason,
      })),
      busy: busy.map((a): Interval => ({
        start: a.startTime.getTime(),
        end: a.endTime.getTime(),
      })),
      capacity: professional.maxConcurrentAppointments ?? 1,
    };
  }

  private async timeZone(
    manager: EntityManager,
    clinicId: string,
  ): Promise<string> {
    const clinic = await manager.findOne(Clinic, {
      where: { id: clinicId },
      select: { id: true, timeZone: true },
    });
    if (!clinic) {
      throw new NotFoundException('Clínica não encontrada');
    }
    return clinic.timeZone;
  }

  private async professional(
    manager: EntityManager,
    clinicId: string,
    id: string,
  ): Promise<Professional> {
    const professional = await manager.findOne(Professional, {
      where: { id, clinicId, isActive: true },
    });
    if (!professional) {
      throw new UnprocessableEntityException(
        'Profissional não encontrado nesta clínica',
      );
    }
    return professional;
  }

  private async duration(
    manager: EntityManager,
    clinicId: string,
    query: AvailabilityQuery,
  ): Promise<number> {
    if (!query.appointmentTypeId) {
      return query.durationMinutes ?? DEFAULT_DURATION_MINUTES;
    }
    const type = await manager.findOne(AppointmentType, {
      where: {
        id: query.appointmentTypeId,
        clinicId,
        isActive: true,
      },
    });
    if (!type) {
      throw new UnprocessableEntityException(
        'Tipo de atendimento não encontrado nesta clínica',
      );
    }
    return type.durationMinutes;
  }
}

function toHttpError(violation: BookingViolation) {
  switch (violation.kind) {
    case 'closed': {
      const [y, m, d] = violation.date.split('-');
      return new UnprocessableEntityException(
        `Clínica fechada em ${d}/${m}/${y}: ${violation.name}`,
      );
    }
    case 'outside-hours':
      return new UnprocessableEntityException(
        'Fora do horário de atendimento do profissional',
      );
    case 'time-off':
      return new UnprocessableEntityException(
        `Profissional ausente neste horário (${violation.reason})`,
      );
    case 'capacity':
      return new ConflictException(
        violation.capacity === 1
          ? 'Horário indisponível: profissional já tem atendimento neste horário'
          : `Horário lotado: ${violation.booked} de ${violation.capacity} vagas simultâneas já ocupadas`,
      );
  }
}
