import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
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

@Injectable()
export class AppointmentsService {
  constructor(
    @InjectRepository(Appointment)
    private appointmentsRepository: Repository<Appointment>,
    @InjectRepository(Patient)
    private patientsRepository: Repository<Patient>,
    private notificationService: NotificationService,
    private references: ClinicReferences,
  ) {}

  async create(dto: CreateAppointmentDto, clinicId: string) {
    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);

    if (startTime >= endTime) {
      throw new BadRequestException(
        'Horário de início deve ser antes do término',
      );
    }

    await this.references.professional(clinicId, dto.professionalId);
    if (dto.patientId) {
      await this.references.patient(clinicId, dto.patientId);
    }

    // Verificar conflito de horário
    await this.checkTimeSlotConflict(
      clinicId,
      dto.professionalId,
      dto.roomId,
      startTime,
      endTime,
    );

    const appointment = this.appointmentsRepository.create({
      ...dto,
      startTime,
      endTime,
      clinicId,
      status: AppointmentStatus.PENDING,
    });

    return this.appointmentsRepository.save(appointment);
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

    if (dto.startTime || dto.endTime) {
      const startTime = new Date(dto.startTime || appointment.startTime);
      const endTime = new Date(dto.endTime || appointment.endTime);

      if (startTime >= endTime) {
        throw new BadRequestException(
          'Horário de início deve ser antes do término',
        );
      }

      // Verificar conflito, excluindo este agendamento
      await this.checkTimeSlotConflict(
        clinicId,
        dto.professionalId || appointment.professionalId,
        dto.roomId || appointment.roomId,
        startTime,
        endTime,
        id,
      );

      appointment.startTime = startTime;
      appointment.endTime = endTime;
    }

    Object.assign(appointment, dto);
    return this.appointmentsRepository.save(appointment);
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

  async getAvailableSlots(
    clinicId: string,
    professionalId: string,
    date: Date,
    slotDuration: number = 60, // minutos
  ) {
    const dayStart = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
    );
    const dayEnd = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate() + 1,
    );

    const appointments = await this.appointmentsRepository.find({
      where: {
        clinicId,
        professionalId,
        startTime: Between(dayStart, dayEnd),
        status: AppointmentStatus.CONFIRMED,
      },
    });

    // Gerar slots do dia (ex: 8h-18h com slots de 1h)
    const slots: Array<{ start: Date; end: Date; available: boolean }> = [];
    const startHour = 8;
    const endHour = 18;

    for (let hour = startHour; hour < endHour; hour++) {
      const slotStart = new Date(date);
      slotStart.setHours(hour, 0, 0, 0);
      const slotEnd = new Date(slotStart);
      slotEnd.setMinutes(slotEnd.getMinutes() + slotDuration);

      const isConflict = appointments.some(
        (apt) => apt.startTime < slotEnd && apt.endTime > slotStart,
      );

      if (!isConflict) {
        slots.push({
          start: slotStart,
          end: slotEnd,
          available: true,
        });
      }
    }

    return slots;
  }

  private async checkTimeSlotConflict(
    clinicId: string,
    professionalId: string,
    roomId: string | undefined,
    startTime: Date,
    endTime: Date,
    excludeAppointmentId?: string,
  ) {
    let query = this.appointmentsRepository.createQueryBuilder('appointment');

    query = query.where('appointment.clinicId = :clinicId', { clinicId });
    query = query.andWhere(
      '(appointment.status = :pending OR appointment.status = :confirmed)',
      {
        pending: AppointmentStatus.PENDING,
        confirmed: AppointmentStatus.CONFIRMED,
      },
    );

    // Conflito se o profissional está ocupado
    query = query.andWhere('appointment.professionalId = :professionalId', {
      professionalId,
    });

    query = query.andWhere(
      'appointment.startTime < :endTime AND appointment.endTime > :startTime',
      {
        startTime,
        endTime,
      },
    );

    if (excludeAppointmentId) {
      query = query.andWhere('appointment.id != :excludeId', {
        excludeId: excludeAppointmentId,
      });
    }

    const conflict = await query.getOne();

    if (conflict) {
      throw new ConflictException(
        'Horário indisponível: profissional já tem agendamento',
      );
    }

    // Se tiver sala específica, verificar conflito na sala também
    if (roomId) {
      const roomQuery = this.appointmentsRepository
        .createQueryBuilder('appointment')
        .where('appointment.clinicId = :clinicId', { clinicId })
        .andWhere('appointment.roomId = :roomId', { roomId })
        .andWhere(
          '(appointment.status = :pending OR appointment.status = :confirmed)',
          {
            pending: AppointmentStatus.PENDING,
            confirmed: AppointmentStatus.CONFIRMED,
          },
        )
        .andWhere(
          'appointment.startTime < :endTime AND appointment.endTime > :startTime',
          {
            startTime,
            endTime,
          },
        );

      if (excludeAppointmentId) {
        roomQuery.andWhere('appointment.id != :excludeId', {
          excludeId: excludeAppointmentId,
        });
      }

      const roomConflict = await roomQuery.getOne();

      if (roomConflict) {
        throw new ConflictException(
          'Horário indisponível: sala já está ocupada',
        );
      }
    }
  }
}
