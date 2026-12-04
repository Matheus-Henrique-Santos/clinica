import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import {
  Appointment,
  AppointmentStatus,
} from '../../entities/appointment.entity';
import { CreateAppointmentDto } from '../../dto/create-appointment.dto';
import { UpdateAppointmentDto } from '../../dto/update-appointment.dto';
import { ChangeStatusDto } from '../../dto/change-status.dto';
import { NotificationService } from '../../../notifications/services/notification.service';
import { Patient } from '../../../patients/entities/patient.entity';
import { ClinicReferences } from '../../../../shared/tenancy/clinic-references.service';
import { AppointmentType } from '../../../availability/entities/appointment-type.entity';
import {
  ACTIVE_STATUSES,
  AvailabilityService,
} from '../../../availability/services/availability.service';

@Injectable()
export class AppointmentsService {
  constructor(
    @InjectRepository(Appointment)
    private appointmentsRepository: Repository<Appointment>,
    @InjectRepository(Patient)
    private patientsRepository: Repository<Patient>,
    @InjectRepository(AppointmentType)
    private typesRepository: Repository<AppointmentType>,
    private notificationService: NotificationService,
    private references: ClinicReferences,
    private availability: AvailabilityService,
    private dataSource: DataSource,
  ) {}

  async create(dto: CreateAppointmentDto, clinicId: string) {
    await this.references.professional(clinicId, dto.professionalId);
    if (dto.patientId) {
      await this.references.patient(clinicId, dto.patientId);
    }
    const startTime = new Date(dto.startTime);
    const endTime = await this.resolveEnd(clinicId, dto, startTime);

    return this.dataSource.transaction(async (manager) => {
      await this.availability.assertBookable(manager, clinicId, {
        professionalId: dto.professionalId,
        start: startTime,
        end: endTime,
      });
      await this.assertRoomFree(manager, clinicId, dto.roomId, {
        startTime,
        endTime,
      });

      return manager.save(
        manager.create(Appointment, {
          ...dto,
          startTime,
          endTime,
          clinicId,
          status: AppointmentStatus.PENDING,
        }),
      );
    });
  }

  async findAll(
    clinicId: string,
    filters?: {
      patientId?: string;
      professionalId?: string;
      startDate?: Date;
      endDate?: Date;
      status?: AppointmentStatus;
      roomId?: string;
    },
  ) {
    let query = this.appointmentsRepository.createQueryBuilder('appointment');

    query = query.where('appointment.clinicId = :clinicId', { clinicId });

    if (filters?.patientId) {
      query = query.andWhere('appointment.patientId = :patientId', {
        patientId: filters.patientId,
      });
    }

    if (filters?.professionalId) {
      query = query.andWhere('appointment.professionalId = :professionalId', {
        professionalId: filters.professionalId,
      });
    }

    if (filters?.roomId) {
      query = query.andWhere('appointment.roomId = :roomId', {
        roomId: filters.roomId,
      });
    }

    if (filters?.status) {
      query = query.andWhere('appointment.status = :status', {
        status: filters.status,
      });
    }

    if (filters?.startDate && filters?.endDate) {
      query = query.andWhere(
        'appointment.startTime BETWEEN :startDate AND :endDate',
        {
          startDate: filters.startDate,
          endDate: filters.endDate,
        },
      );
    }

    return query.orderBy('appointment.startTime', 'ASC').getMany();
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
    const appointment = await this.findById(id, clinicId);

    if (dto.professionalId) {
      await this.references.professional(clinicId, dto.professionalId);
    }
    if (dto.patientId) {
      await this.references.patient(clinicId, dto.patientId);
    }

    const reschedules =
      dto.startTime !== undefined ||
      dto.endTime !== undefined ||
      dto.appointmentTypeId !== undefined ||
      (dto.professionalId !== undefined &&
        dto.professionalId !== appointment.professionalId) ||
      (dto.roomId !== undefined && dto.roomId !== appointment.roomId);

    if (!reschedules) {
      Object.assign(appointment, dto);
      return this.appointmentsRepository.save(appointment);
    }

    const startTime = new Date(dto.startTime ?? appointment.startTime);
    const endTime =
      dto.endTime || dto.appointmentTypeId
        ? await this.resolveEnd(clinicId, dto, startTime)
        : new Date(
            startTime.getTime() +
              (appointment.endTime.getTime() - appointment.startTime.getTime()),
          );
    const professionalId = dto.professionalId ?? appointment.professionalId;
    const roomId = dto.roomId ?? appointment.roomId;

    return this.dataSource.transaction(async (manager) => {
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

      Object.assign(appointment, dto, { startTime, endTime });
      return manager.save(appointment);
    });
  }

  async changeStatus(id: string, dto: ChangeStatusDto, clinicId: string) {
    const appointment = await this.findById(id, clinicId);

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

    const allowedTransitions = validTransitions[appointment.status] || [];
    if (!allowedTransitions.includes(dto.status)) {
      throw new BadRequestException(
        `Transição inválida de ${appointment.status} para ${dto.status}`,
      );
    }

    appointment.status = dto.status;
    const saved = await this.appointmentsRepository.save(appointment);

    // Enviar notificações baseadas no status
    const patient = appointment.patientId
      ? await this.patientsRepository.findOne({
          where: { id: appointment.patientId },
        })
      : null;

    if (patient && patient.email) {
      try {
        if (dto.status === AppointmentStatus.CONFIRMED) {
          await this.notificationService.scheduleConfirmation({
            appointmentId: appointment.id,
            patientName: patient.firstName,
            patientEmail: patient.email,
            appointmentDate: appointment.startTime.toISOString(),
          });
        } else if (dto.status === AppointmentStatus.CANCELLED) {
          await this.notificationService.scheduleCancellation(
            appointment.id,
            patient.firstName,
            patient.email,
          );
        }
      } catch (error) {
        console.error('Erro ao agendar notificação:', error);
      }
    }

    return saved;
  }

  async delete(id: string, clinicId: string) {
    const appointment = await this.findById(id, clinicId);

    appointment.status = AppointmentStatus.CANCELLED;
    return this.appointmentsRepository.save(appointment);
  }

  /** End from `endTime`, or start + the appointment type's duration. */
  private async resolveEnd(
    clinicId: string,
    dto: { endTime?: string; appointmentTypeId?: string },
    startTime: Date,
  ): Promise<Date> {
    let endTime: Date;
    if (dto.endTime) {
      endTime = new Date(dto.endTime);
    } else if (dto.appointmentTypeId) {
      const type = await this.typesRepository.findOne({
        where: { id: dto.appointmentTypeId, clinicId, isActive: true },
      });
      if (!type) {
        throw new UnprocessableEntityException(
          'Tipo de atendimento não encontrado nesta clínica',
        );
      }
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

  /** Rooms take one appointment at a time, whoever the professional is. */
  private async assertRoomFree(
    manager: EntityManager,
    clinicId: string,
    roomId: string | null | undefined,
    { startTime, endTime }: { startTime: Date; endTime: Date },
    excludeAppointmentId?: string,
  ) {
    if (!roomId) {
      return;
    }
    const query = manager
      .createQueryBuilder(Appointment, 'appointment')
      .where('appointment.clinicId = :clinicId', { clinicId })
      .andWhere('appointment.roomId = :roomId', { roomId })
      .andWhere('appointment.status IN (:...statuses)', {
        statuses: ACTIVE_STATUSES,
      })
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
