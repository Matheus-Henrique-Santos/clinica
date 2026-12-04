import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import {
  Appointment,
  AppointmentStatus,
} from '../../entities/appointment.entity';
import { Patient } from '../../../patients/entities/patient.entity';
import { NotificationService } from '../../../notifications/services/notification.service';
import { ClinicReferences } from '../../../../shared/tenancy/clinic-references.service';
import {
  asRepository,
  createRepositoryMock,
  RepositoryMock,
} from '../../../../shared/testing/mock-repository';

describe('AppointmentsService', () => {
  let appointments: RepositoryMock<Appointment>;
  let patients: RepositoryMock<Patient>;
  let notifications: {
    scheduleConfirmation: jest.Mock;
    scheduleCancellation: jest.Mock;
  };
  let references: { patient: jest.Mock; professional: jest.Mock };
  let service: AppointmentsService;

  const slot = {
    patientId: 'patient-1',
    professionalId: 'pro-1',
    startTime: '2026-12-07T13:00:00.000Z',
    endTime: '2026-12-07T14:00:00.000Z',
  };

  const existing = (overrides: Partial<Appointment> = {}) =>
    ({
      id: 'apt-1',
      clinicId: 'clinic-a',
      patientId: 'patient-1',
      professionalId: 'pro-1',
      startTime: new Date(slot.startTime),
      endTime: new Date(slot.endTime),
      status: AppointmentStatus.PENDING,
      ...overrides,
    }) as Appointment;

  beforeEach(() => {
    appointments = createRepositoryMock<Appointment>();
    patients = createRepositoryMock<Patient>();
    notifications = {
      scheduleConfirmation: jest.fn().mockResolvedValue(undefined),
      scheduleCancellation: jest.fn().mockResolvedValue(undefined),
    };
    references = {
      patient: jest.fn().mockResolvedValue({ id: 'patient-1' }),
      professional: jest.fn().mockResolvedValue({ id: 'pro-1' }),
    };
    service = new AppointmentsService(
      asRepository(appointments),
      asRepository(patients),
      notifications as unknown as NotificationService,
      references as unknown as ClinicReferences,
    );
  });

  describe('create', () => {
    it('books a pending appointment inside the given clinic', async () => {
      const created = await service.create(slot, 'clinic-a');

      expect(created).toMatchObject({
        clinicId: 'clinic-a',
        status: AppointmentStatus.PENDING,
        startTime: new Date(slot.startTime),
      });
    });

    it('checks that patient and professional belong to the clinic', async () => {
      await service.create(slot, 'clinic-a');

      expect(references.professional).toHaveBeenCalledWith('clinic-a', 'pro-1');
      expect(references.patient).toHaveBeenCalledWith('clinic-a', 'patient-1');
    });

    it("refuses another clinic's professional before touching the agenda", async () => {
      references.professional.mockRejectedValueOnce(
        new UnprocessableEntityException(),
      );

      await expect(service.create(slot, 'clinic-a')).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
      expect(appointments.createQueryBuilder).not.toHaveBeenCalled();
      expect(appointments.save).not.toHaveBeenCalled();
    });

    it('rejects a slot that ends before it starts', async () => {
      await expect(
        service.create(
          { ...slot, endTime: '2026-12-07T12:00:00.000Z' },
          'clinic-a',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(appointments.save).not.toHaveBeenCalled();
    });

    it('refuses to double-book the professional', async () => {
      appointments.queryBuilder.getOne.mockResolvedValueOnce(existing());

      await expect(service.create(slot, 'clinic-a')).rejects.toThrow(
        new ConflictException(
          'Horário indisponível: profissional já tem agendamento',
        ),
      );
      expect(appointments.save).not.toHaveBeenCalled();
    });

    it('refuses to book a room that is already taken', async () => {
      appointments.queryBuilder.getOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(existing({ professionalId: 'pro-2' }));

      await expect(
        service.create({ ...slot, roomId: 'room-1' }, 'clinic-a'),
      ).rejects.toThrow('sala já está ocupada');
    });

    it('only looks for conflicts among active appointments that overlap', async () => {
      await service.create(slot, 'clinic-a');

      const conditions = appointments.queryBuilder.andWhere.mock.calls.map(
        ([sql]) => sql as string,
      );
      expect(conditions).toEqual(
        expect.arrayContaining([
          expect.stringContaining('appointment.status = :pending'),
          'appointment.startTime < :endTime AND appointment.endTime > :startTime',
        ]),
      );
    });
  });

  describe('findById', () => {
    it('scopes the lookup to the clinic and answers 404 otherwise', async () => {
      await expect(
        service.findById('apt-1', 'clinic-b'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(appointments.findOne).toHaveBeenCalledWith({
        where: { id: 'apt-1', clinicId: 'clinic-b' },
      });
    });
  });

  describe('changeStatus', () => {
    it.each([
      [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED],
      [AppointmentStatus.CONFIRMED, AppointmentStatus.COMPLETED],
      [AppointmentStatus.CONFIRMED, AppointmentStatus.NO_SHOW],
    ])('allows %s → %s', async (from, to) => {
      appointments.findOne.mockResolvedValue(existing({ status: from }));

      const saved = await service.changeStatus(
        'apt-1',
        { status: to },
        'clinic-a',
      );

      expect(saved.status).toBe(to);
    });

    it.each([
      [AppointmentStatus.PENDING, AppointmentStatus.COMPLETED],
      [AppointmentStatus.COMPLETED, AppointmentStatus.CANCELLED],
      [AppointmentStatus.CANCELLED, AppointmentStatus.CONFIRMED],
    ])('blocks %s → %s', async (from, to) => {
      appointments.findOne.mockResolvedValue(existing({ status: from }));

      await expect(
        service.changeStatus('apt-1', { status: to }, 'clinic-a'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(appointments.save).not.toHaveBeenCalled();
    });

    it('queues a confirmation e-mail when the patient has an address', async () => {
      appointments.findOne.mockResolvedValue(existing());
      patients.findOne.mockResolvedValue({
        id: 'patient-1',
        firstName: 'Bruno',
        email: 'bruno@example.com',
      });

      await service.changeStatus(
        'apt-1',
        { status: AppointmentStatus.CONFIRMED },
        'clinic-a',
      );

      expect(notifications.scheduleConfirmation).toHaveBeenCalledWith(
        expect.objectContaining({
          appointmentId: 'apt-1',
          patientEmail: 'bruno@example.com',
        }),
      );
    });

    it('keeps the new status even if queueing the e-mail fails', async () => {
      appointments.findOne.mockResolvedValue(existing());
      patients.findOne.mockResolvedValue({
        id: 'patient-1',
        firstName: 'Bruno',
        email: 'bruno@example.com',
      });
      notifications.scheduleConfirmation.mockRejectedValue(
        new Error('redis down'),
      );
      jest.spyOn(console, 'error').mockImplementation(() => undefined);

      const saved = await service.changeStatus(
        'apt-1',
        { status: AppointmentStatus.CONFIRMED },
        'clinic-a',
      );

      expect(saved.status).toBe(AppointmentStatus.CONFIRMED);
    });
  });

  it('cancels instead of deleting', async () => {
    appointments.findOne.mockResolvedValue(existing());

    const result = await service.delete('apt-1', 'clinic-a');

    expect(result.status).toBe(AppointmentStatus.CANCELLED);
  });

  describe('update', () => {
    it("refuses moving the appointment to another clinic's patient", async () => {
      appointments.findOne.mockResolvedValue(existing());
      references.patient.mockRejectedValueOnce(
        new UnprocessableEntityException(),
      );

      await expect(
        service.update('apt-1', { patientId: 'patient-x' }, 'clinic-a'),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(appointments.save).not.toHaveBeenCalled();
    });
  });
});
