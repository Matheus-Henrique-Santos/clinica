import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, SelectQueryBuilder } from 'typeorm';
import {
  Appointment,
  AppointmentStatus,
} from '../../appointments/entities/appointment.entity';
import { UserRole } from '../../auth/entities/user.entity';
import { Clinic } from '../../clinics/entities/clinic.entity';
import { RecordStatus } from '../../evolution/domain/clinical-record';
import { Evolution } from '../../evolution/entities/evolution.entity';
import { addDays, CalendarDate } from '../../holidays/domain/calendar-date';
import { HolidayCalendarService } from '../../holidays/services/holiday-calendar.service';
import { wallClock, zonedInstant } from '../../availability/domain/zoned-time';
import { Patient } from '../../patients/entities/patient.entity';
import { Professional } from '../../professionals/entities/professional.entity';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import {
  attendance,
  Attendance,
  dailyCounts,
  DayCount,
  DayTotals,
  OFF_THE_BOOKS,
  StatusCount,
  summarizeStatuses,
} from '../domain/day-summary';

/** Days looked back for finished sessions still missing a signed record. */
export const PENDING_RECORDS_WINDOW_DAYS = 14;
/** Days behind the attendance rate. */
export const ATTENDANCE_WINDOW_DAYS = 30;
/** Days in the "coming up" strip, starting on the selected day. */
export const WEEK_DAYS = 7;
const PENDING_RECORDS_LIMIT = 20;

/** Current instant; swapped in tests to pin "today". */
export const DASHBOARD_CLOCK = Symbol('DASHBOARD_CLOCK');
export type Clock = () => Date;

export interface AgendaItem {
  id: string;
  startTime: Date;
  endTime: Date;
  status: AppointmentStatus;
  patientId: string | null;
  patientName: string | null;
  professionalId: string;
  professionalName: string | null;
  seriesId: string | null;
}

export interface PendingRecord {
  appointmentId: string;
  patientId: string;
  patientName: string | null;
  professionalName: string | null;
  startTime: Date;
  /** A draft exists and only needs signing. */
  hasDraft: boolean;
}

export interface DayDashboard {
  date: CalendarDate;
  timeZone: string;
  /** `professional` when the caller only sees their own agenda. */
  scope: 'clinic' | 'professional';
  holiday: { name: string; closed: boolean } | null;
  totals: DayTotals;
  agenda: AgendaItem[];
  week: DayCount[];
  attendance: Attendance & { windowDays: number };
  /** Null for roles that do not write clinical records (reception). */
  pendingRecords: {
    total: number;
    windowDays: number;
    items: PendingRecord[];
  } | null;
}

interface Scope {
  clinicId: string;
  professionalId: string | null;
}

/**
 * Everything the home screen shows for one clinic-local day, built from a
 * handful of aggregate queries (no per-row lookups). Professionals see their
 * own agenda; owners, reception and admins see the whole clinic.
 */
@Injectable()
export class DashboardService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly holidays: HolidayCalendarService,
    @Inject(DASHBOARD_CLOCK) private readonly now: Clock,
  ) {}

  async day(
    clinicId: string,
    user: AuthenticatedUser,
    requested?: CalendarDate,
  ): Promise<DayDashboard> {
    const clinic = await this.dataSource.manager.findOne(Clinic, {
      where: { id: clinicId },
      select: { id: true, timeZone: true },
    });
    if (!clinic) {
      throw new NotFoundException('Clínica não encontrada');
    }
    const timeZone = clinic.timeZone;
    // The agenda follows the selected day; the follow-up lists (attendance,
    // pending records) always look back from today, so browsing another day
    // never hides work that is still open.
    const today = wallClock(this.now(), timeZone).date;
    const date = requested ?? today;
    const todayEnd = zonedInstant(today, 24 * 60, timeZone);
    const scope: Scope = {
      clinicId,
      professionalId: await this.ownProfessionalId(clinicId, user),
    };

    const dayStart = zonedInstant(date, 0, timeZone);
    const dayEnd = zonedInstant(date, 24 * 60, timeZone);
    const writesRecords = user.role !== UserRole.RECEPTIONIST;

    const [holiday, dayCounts, agenda, week, attendanceCounts, pending] =
      await Promise.all([
        this.holidays.between(clinicId, date, date),
        this.statusCounts(scope, dayStart, dayEnd),
        this.agenda(scope, dayStart, dayEnd),
        this.weekStarts(
          scope,
          dayStart,
          zonedInstant(addDays(date, WEEK_DAYS), 0, timeZone),
        ),
        this.statusCounts(
          scope,
          zonedInstant(addDays(today, 1 - ATTENDANCE_WINDOW_DAYS), 0, timeZone),
          todayEnd,
        ),
        writesRecords
          ? this.pendingRecords(
              scope,
              zonedInstant(
                addDays(today, 1 - PENDING_RECORDS_WINDOW_DAYS),
                0,
                timeZone,
              ),
              todayEnd,
            )
          : null,
      ]);

    return {
      date,
      timeZone,
      scope: scope.professionalId ? 'professional' : 'clinic',
      holiday: holiday.length
        ? {
            name: holiday.map((h) => h.name).join(' · '),
            closed: holiday.some((h) => h.closed),
          }
        : null,
      totals: summarizeStatuses(dayCounts),
      agenda,
      week: dailyCounts(
        date,
        WEEK_DAYS,
        week.map((start) => wallClock(start, timeZone).date),
      ),
      attendance: {
        ...attendance(attendanceCounts),
        windowDays: ATTENDANCE_WINDOW_DAYS,
      },
      pendingRecords: pending && {
        ...pending,
        windowDays: PENDING_RECORDS_WINDOW_DAYS,
      },
    };
  }

  /**
   * Professionals are limited to their own profile. Without one there is
   * nothing of theirs to show, which is a setup problem worth surfacing.
   */
  private async ownProfessionalId(
    clinicId: string,
    user: AuthenticatedUser,
  ): Promise<string | null> {
    if (user.role !== UserRole.PROFESSIONAL) {
      return null;
    }
    const professional = await this.dataSource.manager.findOne(Professional, {
      where: { clinicId, userId: user.id, isActive: true },
      select: { id: true },
    });
    if (!professional) {
      throw new ForbiddenException(
        'Seu usuário não está vinculado a um profissional ativo da clínica',
      );
    }
    return professional.id;
  }

  private appointments(scope: Scope): SelectQueryBuilder<Appointment> {
    const query = this.dataSource
      .createQueryBuilder(Appointment, 'a')
      .where('a.clinicId = :clinicId', { clinicId: scope.clinicId });
    if (scope.professionalId) {
      query.andWhere('a.professionalId = :professionalId', {
        professionalId: scope.professionalId,
      });
    }
    return query;
  }

  /** Appointments that touch [from, to), counted by status. */
  private async statusCounts(
    scope: Scope,
    from: Date,
    to: Date,
  ): Promise<StatusCount[]> {
    const rows = await this.appointments(scope)
      .select('a.status', 'status')
      .addSelect('COUNT(*)::int', 'count')
      .andWhere('a.startTime >= :from AND a.startTime < :to', { from, to })
      .groupBy('a.status')
      .getRawMany<StatusCount>();
    return rows.map((r) => ({ status: r.status, count: Number(r.count) }));
  }

  private async agenda(
    scope: Scope,
    from: Date,
    to: Date,
  ): Promise<AgendaItem[]> {
    const rows = await this.withNames(this.appointments(scope))
      .select([
        'a.id AS id',
        'a.startTime AS "startTime"',
        'a.endTime AS "endTime"',
        'a.status AS status',
        'a.patientId AS "patientId"',
        'a.professionalId AS "professionalId"',
        'a.seriesId AS "seriesId"',
      ])
      .addSelect(PATIENT_NAME, 'patientName')
      .addSelect(PROFESSIONAL_NAME, 'professionalName')
      .andWhere('a.startTime >= :from AND a.startTime < :to', { from, to })
      .andWhere('a.status NOT IN (:...off)', { off: OFF_THE_BOOKS })
      .orderBy('a.startTime', 'ASC')
      .addOrderBy('a.id', 'ASC')
      .getRawMany<AgendaItem>();
    return rows;
  }

  /**
   * Start of every appointment still on the books in the window (same rule
   * as `totals.scheduled`), bucketed by local day in memory.
   */
  private async weekStarts(
    scope: Scope,
    from: Date,
    to: Date,
  ): Promise<Date[]> {
    const rows = await this.appointments(scope)
      .select('a.startTime', 'startTime')
      .andWhere('a.startTime >= :from AND a.startTime < :to', { from, to })
      .andWhere('a.status NOT IN (:...off)', { off: OFF_THE_BOOKS })
      .getRawMany<{ startTime: Date }>();
    return rows.map((r) => r.startTime);
  }

  /**
   * Finished sessions with a patient but no signed evolution yet, newest
   * first. A draft counts as pending: it is not part of the record until
   * signed.
   */
  private async pendingRecords(scope: Scope, from: Date, to: Date) {
    const query = this.withNames(this.appointments(scope))
      .leftJoin(
        Evolution,
        'signed',
        'signed.appointmentId = CAST(a.id AS varchar) AND signed.isActive = true AND signed.status = :signedStatus',
        { signedStatus: RecordStatus.SIGNED },
      )
      .andWhere('a.status = :completed', {
        completed: AppointmentStatus.COMPLETED,
      })
      .andWhere('a.patientId IS NOT NULL')
      .andWhere('a.startTime >= :from AND a.startTime < :to', { from, to })
      .andWhere('signed.id IS NULL');

    const [total, items] = await Promise.all([
      query.clone().getCount(),
      query
        .clone()
        .select([
          'a.id AS "appointmentId"',
          'a.patientId AS "patientId"',
          'a.startTime AS "startTime"',
        ])
        .addSelect(PATIENT_NAME, 'patientName')
        .addSelect(PROFESSIONAL_NAME, 'professionalName')
        .addSelect(HAS_DRAFT, 'hasDraft')
        .orderBy('a.startTime', 'DESC')
        .limit(PENDING_RECORDS_LIMIT)
        .setParameter('draftStatus', RecordStatus.DRAFT)
        .getRawMany<PendingRecord>(),
    ]);

    return { total, items };
  }

  private withNames(query: SelectQueryBuilder<Appointment>) {
    return query
      .leftJoin(Patient, 'p', 'CAST(p.id AS varchar) = a.patientId')
      .leftJoin(
        Professional,
        'pro',
        'CAST(pro.id AS varchar) = a.professionalId',
      );
  }
}

const PATIENT_NAME = `NULLIF(TRIM(CONCAT(p."firstName", ' ', COALESCE(p."lastName", ''))), '')`;
const PROFESSIONAL_NAME = `NULLIF(TRIM(CONCAT(pro."firstName", ' ', COALESCE(pro."lastName", ''))), '')`;
const HAS_DRAFT = `EXISTS (SELECT 1 FROM evolutions d WHERE d."appointmentId" = CAST(a.id AS varchar) AND d."isActive" = true AND d.status = :draftStatus)`;
