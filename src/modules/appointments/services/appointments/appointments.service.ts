import {
  Inject,
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import {
  Appointment,
  AppointmentStatus,
} from '../../entities/appointment.entity';
import { AppointmentStatusChange } from '../../entities/appointment-status-change.entity';
import { Evolution } from '../../../evolution/entities/evolution.entity';
import { RecordStatus } from '../../../evolution/domain/clinical-record';
import { CreateAppointmentDto } from '../../dto/create-appointment.dto';
import { UpdateAppointmentDto } from '../../dto/update-appointment.dto';
import { ChangeStatusDto } from '../../dto/change-status.dto';
import {
  DEFAULT_LIST_WINDOW_DAYS,
  ListAppointmentsQuery,
  MAX_LIST_RANGE_DAYS,
} from '../../dto/list-appointments.query';
import { PatientNotices } from '../../../notifications/services/patient-notices.service';
import { Patient } from '../../../patients/entities/patient.entity';
import { ClinicReferences } from '../../../../shared/tenancy/clinic-references.service';
import { AppointmentType } from '../../../availability/entities/appointment-type.entity';
import {
  ACTIVE_STATUSES,
  AvailabilityService,
  lockProfessionalAgenda,
  takesPlace,
} from '../../../availability/services/availability.service';
import { SchedulingDriverName } from '../../../../config/env.validation';
import {
  SCHEDULING_PORT,
  type SchedulingPort,
} from '../../../scheduling/scheduling.port';

/** Current instant; swapped in tests to pin "now". */
export const APPOINTMENTS_CLOCK = Symbol('APPOINTMENTS_CLOCK');
export type AppointmentsClock = () => Date;

/** Outcomes that only exist once the session has started. */
const OUTCOMES: readonly AppointmentStatus[] = [
  AppointmentStatus.COMPLETED,
  AppointmentStatus.NO_SHOW,
  AppointmentStatus.NO_SHOW_WITHOUT_WARNING,
];

/** Outcomes the session dialog marks, and so the ones that can be undone. */
const UNDOABLE: readonly AppointmentStatus[] = [
  AppointmentStatus.COMPLETED,
  AppointmentStatus.NO_SHOW,
];

/** How long after marking done or no-show the mark can still be undone. */
export const OUTCOME_UNDO_MINUTES = 15;

@Injectable()
export class AppointmentsService {
  constructor(
    @InjectRepository(Appointment)
    private appointmentsRepository: Repository<Appointment>,
    @InjectRepository(Patient)
    private patientsRepository: Repository<Patient>,
    @InjectRepository(AppointmentType)
    private typesRepository: Repository<AppointmentType>,
    private notices: PatientNotices,
    private references: ClinicReferences,
    private availability: AvailabilityService,
    private dataSource: DataSource,
    @Inject(SCHEDULING_PORT) private scheduling: SchedulingPort,
    @Inject(APPOINTMENTS_CLOCK) private now: AppointmentsClock,
  ) {}

  async create(dto: CreateAppointmentDto, clinicId: string) {
    await this.references.professional(clinicId, dto.professionalId);
    if (dto.patientId) {
      await this.references.patient(clinicId, dto.patientId);
    }
    const startTime = new Date(dto.startTime);
    const endTime = await this.resolveEnd(clinicId, dto, startTime);

    return this.dataSource.transaction(async (manager) => {
      await this.references.holdClinic(manager, clinicId);
      if (dto.patientId) {
        await this.references.holdPatient(manager, clinicId, dto.patientId);
      }
      await this.availability.assertBookable(manager, clinicId, {
        professionalId: dto.professionalId,
        start: startTime,
        end: endTime,
      });
      await this.assertRoomFree(manager, clinicId, dto.roomId, {
        startTime,
        endTime,
      });

      const saved = await manager.save(
        manager.create(Appointment, {
          ...dto,
          startTime,
          endTime,
          clinicId,
          status: AppointmentStatus.PENDING,
        }),
      );
      await this.scheduling.reserve(manager, clinicId, [
        {
          appointmentId: saved.id,
          professionalId: saved.professionalId,
          start: startTime,
          end: endTime,
        },
      ]);
      return saved;
    });
  }

  /**
   * Lists the clinic's appointments, optionally within a time window.
   * A window selects every appointment that overlaps it (start < end and
   * end > start) and may span at most {@link MAX_LIST_RANGE_DAYS} days.
   */
  async findAll(clinicId: string, filters: ListAppointmentsQuery = {}) {
    const query = this.appointmentsRepository
      .createQueryBuilder('appointment')
      .where('appointment.clinicId = :clinicId', { clinicId });

    if (filters.patientId) {
      query.andWhere('appointment.patientId = :patientId', {
        patientId: filters.patientId,
      });
    }

    if (filters.professionalId) {
      query.andWhere('appointment.professionalId = :professionalId', {
        professionalId: filters.professionalId,
      });
    }

    if (filters.roomId) {
      query.andWhere('appointment.roomId = :roomId', {
        roomId: filters.roomId,
      });
    }

    if (filters.status) {
      query.andWhere('appointment.status = :status', {
        status: filters.status,
      });
    }

    const { from, to } = this.listWindow(filters);
    query
      .andWhere('appointment.startTime < :to', { to })
      .andWhere('appointment.endTime > :from', { from });

    const appointments = await query
      .orderBy('appointment.startTime', 'ASC')
      .getMany();
    return this.withPatientNames(clinicId, appointments);
  }

  /**
   * Adds `patientName` to each listed appointment with one extra query, so the
   * agenda never has to load the clinic's whole patient list to label events.
   */
  private async withPatientNames(
    clinicId: string,
    appointments: Appointment[],
  ) {
    const ids = [
      ...new Set(appointments.map((a) => a.patientId).filter((id) => !!id)),
    ];
    const patients = ids.length
      ? await this.patientsRepository.find({
          where: { clinicId, id: In(ids) },
          select: { id: true, firstName: true, lastName: true },
        })
      : [];
    const names = new Map(
      patients.map((p) => [
        p.id,
        [p.firstName, p.lastName].filter(Boolean).join(' '),
      ]),
    );
    return appointments.map((appointment) =>
      Object.assign(appointment, {
        patientName: appointment.patientId
          ? (names.get(appointment.patientId) ?? null)
          : null,
      }),
    );
  }

  /**
   * The listing always covers a bounded window: the one asked for (at most
   * MAX_LIST_RANGE_DAYS) or, when none is given, DEFAULT_LIST_WINDOW_DAYS
   * before and after now — never the clinic's whole history.
   */
  private listWindow(filters: ListAppointmentsQuery): { from: Date; to: Date } {
    if (!filters.startDate || !filters.endDate) {
      const now = Date.now();
      const half = DEFAULT_LIST_WINDOW_DAYS * 86_400_000;
      return { from: new Date(now - half), to: new Date(now + half) };
    }

    const from = new Date(filters.startDate);
    const to = new Date(filters.endDate);
    const span = (to.getTime() - from.getTime()) / 86_400_000;
    if (span <= 0 || span > MAX_LIST_RANGE_DAYS) {
      throw new BadRequestException(
        `O período deve terminar depois do início e cobrir no máximo ${MAX_LIST_RANGE_DAYS} dias`,
      );
    }
    return { from, to };
  }

  async findById(id: string, clinicId: string) {
    const appointment = await this.appointmentsRepository.findOne({
      where: { id, clinicId },
    });

    if (!appointment) {
      throw new NotFoundException('Agendamento não encontrado');
    }

    return appointment;
  }

  async update(id: string, dto: UpdateAppointmentDto, clinicId: string) {
    const current = await this.findById(id, clinicId);

    // The form resends who was already there, even if removed since then.
    if (dto.professionalId && dto.professionalId !== current.professionalId) {
      await this.references.professional(clinicId, dto.professionalId);
    }
    const newPatientId =
      dto.patientId && dto.patientId !== current.patientId
        ? dto.patientId
        : null;
    if (newPatientId) {
      await this.references.patient(clinicId, newPatientId);
    }

    const startTime = dto.startTime
      ? new Date(dto.startTime)
      : current.startTime;
    const endTime =
      dto.endTime || dto.appointmentTypeId
        ? await this.resolveEnd(
            clinicId,
            dto,
            startTime,
            current.appointmentTypeId,
          )
        : new Date(
            startTime.getTime() +
              (current.endTime.getTime() - current.startTime.getTime()),
          );
    const professionalId = dto.professionalId ?? current.professionalId;
    const roomId = 'roomId' in dto ? (dto.roomId ?? null) : current.roomId;

    // The web form resends start/end on every save: only a real change of
    // time, professional or room goes through the booking rules again.
    const moved =
      startTime.getTime() !== current.startTime.getTime() ||
      endTime.getTime() !== current.endTime.getTime() ||
      professionalId !== current.professionalId ||
      (roomId ?? null) !== (current.roomId ?? null);

    const changes: Partial<Appointment> = {
      ...dto,
      startTime,
      endTime,
    };

    if (!moved) {
      await this.dataSource.transaction(async (manager) => {
        if (newPatientId) {
          await this.references.holdPatient(manager, clinicId, newPatientId);
        }
        await manager.update(Appointment, { id, clinicId }, changes);
      });
      return this.findById(id, clinicId);
    }

    if (!ACTIVE_STATUSES.includes(current.status)) {
      throw new UnprocessableEntityException(
        'Só agendamentos pendentes ou confirmados podem ser remarcados',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      await this.references.holdClinic(manager, clinicId);
      // An old booking left open does not go back to the agenda without its patient.
      const expected =
        newPatientId ?? (endTime > new Date() ? current.patientId : null);
      if (expected) {
        await this.references.holdPatient(manager, clinicId, expected);
      }
      await this.availability.assertBookable(manager, clinicId, {
        professionalId,
        start: startTime,
        end: endTime,
        excludeAppointmentId: id,
      });
      await this.assertRoomFree(
        manager,
        clinicId,
        roomId,
        { startTime, endTime },
        id,
      );

      // Re-read under a row lock: a cancel that committed while we waited
      // for the agenda lock must not be undone by this move.
      const fresh = await manager.findOne(Appointment, {
        where: { id, clinicId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!fresh || !ACTIVE_STATUSES.includes(fresh.status)) {
        throw new ConflictException(
          'O agendamento foi cancelado ou concluído enquanto era remarcado',
        );
      }

      await this.scheduling.move(manager, clinicId, [
        { appointmentId: id, professionalId, start: startTime, end: endTime },
      ]);
      await manager.update(Appointment, { id, clinicId }, changes);
      return { ...fresh, ...changes };
    });
  }

  async changeStatus(
    id: string,
    dto: ChangeStatusDto,
    clinicId: string,
    actorId: string,
  ) {
    const validTransitions: Record<AppointmentStatus, AppointmentStatus[]> = {
      [AppointmentStatus.PENDING]: [
        AppointmentStatus.CONFIRMED,
        AppointmentStatus.CANCELLED,
      ],
      [AppointmentStatus.CONFIRMED]: [
        AppointmentStatus.COMPLETED,
        AppointmentStatus.CANCELLED,
        AppointmentStatus.NO_SHOW,
      ],
      [AppointmentStatus.COMPLETED]: [],
      [AppointmentStatus.CANCELLED]: [],
      [AppointmentStatus.NO_SHOW]: [],
      [AppointmentStatus.NO_SHOW_WITHOUT_WARNING]: [],
      [AppointmentStatus.RESCHEDULED]: [],
    };

    const { appointment } = await this.transitionStatus(
      id,
      clinicId,
      actorId,
      dto.status,
      ({ status: current, startTime }) => {
        const allowedTransitions = validTransitions[current] || [];
        if (!allowedTransitions.includes(dto.status)) {
          throw new BadRequestException(
            `Transição inválida de ${current} para ${dto.status}`,
          );
        }
        // Read under the row lock: a session moved to a later time meanwhile
        // is judged by its new start.
        if (
          OUTCOMES.includes(dto.status) &&
          startTime.getTime() > this.now().getTime()
        ) {
          throw new ConflictException(
            'A sessão ainda não começou: realizado e falta só podem ser marcados a partir do horário de início',
          );
        }
      },
    );
    if (dto.status === AppointmentStatus.CONFIRMED) {
      await this.notices.confirmed(appointment);
    } else if (dto.status === AppointmentStatus.CANCELLED) {
      await this.notices.cancelled(appointment);
    }
    return appointment;
  }

  /**
   * Cancels instead of deleting. Cancelling twice is a no-op; a finished
   * appointment (completed, no-show) keeps its history and is a 409.
   */
  async delete(id: string, clinicId: string, actorId: string) {
    const { appointment, changed } = await this.transitionStatus(
      id,
      clinicId,
      actorId,
      AppointmentStatus.CANCELLED,
      ({ status: current }) => {
        if (current === AppointmentStatus.CANCELLED) return 'unchanged';
        if (!ACTIVE_STATUSES.includes(current)) {
          throw new ConflictException(
            'Só agendamentos pendentes ou confirmados podem ser cancelados',
          );
        }
      },
    );
    if (changed) await this.notices.cancelled(appointment);
    return appointment;
  }

  /**
   * Takes back a done or no-show marked by mistake: the session is confirmed
   * again, for a short while after the mark and only while no signed note
   * stands on it. A no-show had freed its hour, so it only comes back if the
   * hour and the room are still free. Who marked and who undid stay in the
   * status history.
   */
  async undoOutcome(id: string, clinicId: string, actorId: string) {
    const seen = await this.findById(id, clinicId);
    const appointment = await this.dataSource.transaction(async (manager) => {
      // Same order as every booking and move (agenda, then row): no deadlock.
      if (seen.status === AppointmentStatus.NO_SHOW) {
        await lockProfessionalAgenda(manager, seen.professionalId);
      }
      const current = await manager.findOne(Appointment, {
        where: { id, clinicId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!current) {
        throw new NotFoundException('Agendamento não encontrado');
      }
      if (!UNDOABLE.includes(current.status)) {
        throw new ConflictException(
          'Só dá para desfazer uma sessão marcada como realizada ou falta',
        );
      }
      if (!current.outcomeAt) {
        throw new ConflictException(
          'Esta sessão não tem marcação registrada para desfazer',
        );
      }
      const deadline =
        current.outcomeAt.getTime() + OUTCOME_UNDO_MINUTES * 60_000;
      if (this.now().getTime() > deadline) {
        throw new ConflictException(
          `O prazo para desfazer acabou: dá para desfazer até ${OUTCOME_UNDO_MINUTES} minutos depois de marcar`,
        );
      }
      // Read under a share lock: a signature committing meanwhile is waited
      // for and seen, never missed.
      const notes = await manager.find(Evolution, {
        where: { clinicId, appointmentId: id, isActive: true },
        select: { id: true, status: true },
        lock: { mode: 'pessimistic_read' },
      });
      if (notes.some((note) => note.status === RecordStatus.SIGNED)) {
        throw new ConflictException(
          'A evolução desta sessão já foi assinada no prontuário: corrija com um adendo',
        );
      }
      if (
        this.scheduling.driver !== SchedulingDriverName.Local &&
        !current.agendaBookingId
      ) {
        throw new ConflictException(
          'Esta sessão está sem reserva na agenda compartilhada: agende de novo',
        );
      }
      if (current.status === AppointmentStatus.NO_SHOW) {
        if (
          seen.status !== AppointmentStatus.NO_SHOW ||
          seen.professionalId !== current.professionalId
        ) {
          throw new ConflictException(
            'A sessão mudou enquanto era desfeita: abra de novo e tente outra vez',
          );
        }
        await this.assertHourStillFree(manager, clinicId, current);
      }
      return this.applyStatus(
        manager,
        current,
        AppointmentStatus.CONFIRMED,
        actorId,
        true,
      );
    });
    return appointment;
  }

  /** A no-show gave its hour away: the same booking rules decide if it is still there. */
  private async assertHourStillFree(
    manager: EntityManager,
    clinicId: string,
    current: Appointment,
  ) {
    const taken = () =>
      new ConflictException(
        'O horário desta sessão já foi ocupado por outro atendimento',
      );
    try {
      await this.availability.assertBookable(manager, clinicId, {
        professionalId: current.professionalId,
        start: current.startTime,
        end: current.endTime,
        excludeAppointmentId: current.id,
      });
      await this.assertRoomFree(
        manager,
        clinicId,
        current.roomId,
        current,
        current.id,
      );
    } catch (error) {
      if (error instanceof ConflictException) throw taken();
      // Hours or time off changed since the mark: say so as an undo.
      if (error instanceof UnprocessableEntityException) {
        throw new ConflictException(
          `Não dá para devolver o horário desta sessão: ${error.message}`,
        );
      }
      throw error;
    }
  }

  /**
   * Status change under the appointment's row lock, read inside the
   * transaction: a move that commits meanwhile is neither overwritten (only
   * the status column is written) nor judged against a stale status. A
   * cancellation frees the slot in the shared agenda after the commit.
   */
  private async transitionStatus(
    id: string,
    clinicId: string,
    actorId: string,
    next: AppointmentStatus,
    check: (current: Appointment) => 'unchanged' | void,
  ): Promise<{ appointment: Appointment; changed: boolean }> {
    const result = await this.dataSource.transaction(async (manager) => {
      const current = await manager.findOne(Appointment, {
        where: { id, clinicId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!current) {
        throw new NotFoundException('Agendamento não encontrado');
      }
      if (check(current) === 'unchanged') {
        return { appointment: current, changed: false };
      }
      const appointment = await this.applyStatus(
        manager,
        current,
        next,
        actorId,
      );
      return { appointment, changed: true };
    });
    // Only once the cancellation is committed: a rollback must never leave
    // the slot freed in the shared agenda and still taken here.
    if (result.changed && next === AppointmentStatus.CANCELLED) {
      await this.scheduling.release(this.dataSource.manager, clinicId, [id]);
    }
    return result;
  }

  /**
   * Writes the status, and the outcome mark that starts the undo window
   * (any other status, an undo included, clears it), with its history row.
   */
  private async applyStatus(
    manager: EntityManager,
    current: Appointment,
    next: AppointmentStatus,
    actorId: string,
    undo = false,
  ): Promise<Appointment> {
    const marked = UNDOABLE.includes(next);
    const changes = {
      status: next,
      outcomeAt: marked ? this.now() : null,
      outcomeBy: marked ? actorId : null,
    };
    await manager.update(
      Appointment,
      { id: current.id, clinicId: current.clinicId },
      changes,
    );
    await manager.insert(AppointmentStatusChange, {
      clinicId: current.clinicId,
      appointmentId: current.id,
      fromStatus: current.status,
      toStatus: next,
      undo,
      userId: actorId,
    });
    return { ...current, ...changes };
  }

  /**
   * End from `endTime`, or start + the appointment type's duration. A type
   * sent along with `endTime` is still checked against the clinic. An
   * appointment may keep a type that was deactivated after it was booked.
   */
  private async resolveEnd(
    clinicId: string,
    dto: { endTime?: string; appointmentTypeId?: string },
    startTime: Date,
    currentTypeId?: string | null,
  ): Promise<Date> {
    const type = dto.appointmentTypeId
      ? await this.appointmentType(
          clinicId,
          dto.appointmentTypeId,
          dto.appointmentTypeId === currentTypeId,
        )
      : null;

    let endTime: Date;
    if (dto.endTime) {
      endTime = new Date(dto.endTime);
    } else if (type) {
      endTime = new Date(startTime.getTime() + type.durationMinutes * 60_000);
    } else {
      throw new BadRequestException(
        'Informe o término ou o tipo de atendimento',
      );
    }

    if (startTime >= endTime) {
      throw new BadRequestException(
        'Horário de início deve ser antes do término',
      );
    }
    return endTime;
  }

  private async appointmentType(
    clinicId: string,
    id: string,
    evenInactive = false,
  ): Promise<AppointmentType> {
    const type = await this.typesRepository.findOne({
      where: { id, clinicId, ...(evenInactive ? {} : { isActive: true }) },
    });
    if (!type) {
      throw new UnprocessableEntityException(
        'Tipo de atendimento não encontrado nesta clínica',
      );
    }
    return type;
  }

  /**
   * Rooms take one appointment at a time, whoever the professional is.
   * Call after the professional's agenda lock.
   */
  async assertRoomFree(
    manager: EntityManager,
    clinicId: string,
    roomId: string | null | undefined,
    { startTime, endTime }: { startTime: Date; endTime: Date },
    excludeAppointmentId?: string,
  ) {
    if (!roomId) {
      return;
    }
    // Taken after the professional lock, always in this order.
    await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `room:${roomId}`,
    ]);
    const query = manager
      .createQueryBuilder(Appointment, 'appointment')
      .where('appointment.clinicId = :clinicId', { clinicId })
      .andWhere('appointment.roomId = :roomId', { roomId })
      .andWhere(takesPlace('appointment'))
      .andWhere(
        'appointment.startTime < :endTime AND appointment.endTime > :startTime',
        { startTime, endTime },
      );
    if (excludeAppointmentId) {
      query.andWhere('appointment.id != :excludeId', {
        excludeId: excludeAppointmentId,
      });
    }

    if (await query.getOne()) {
      throw new ConflictException('Horário indisponível: sala já está ocupada');
    }
  }
}
