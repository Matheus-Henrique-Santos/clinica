import { SchedulingDriverName } from '../../../../config/env.validation';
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
import { PatientNotices } from '../../../notifications/services/patient-notices.service';
import { ClinicReferences } from '../../../../shared/tenancy/clinic-references.service';
import { AppointmentType } from '../../../availability/entities/appointment-type.entity';
import { AvailabilityService } from '../../../availability/services/availability.service';
import type { DataSource } from 'typeorm';
import { RecordStatus } from '../../../evolution/domain/clinical-record';
import {
  asRepository,
  createRepositoryMock,
  RepositoryMock,
} from '../../../../shared/testing/mock-repository';

describe('AppointmentsService', () => {
  let appointments: RepositoryMock<Appointment>;
  let patients: RepositoryMock<Patient>;
  let notices: { confirmed: jest.Mock; cancelled: jest.Mock };
  let references: {
    patient: jest.Mock;
    professional: jest.Mock;
    holdPatient: jest.Mock;
    holdClinic: jest.Mock;
  };
  let types: RepositoryMock<AppointmentType>;
  let availability: { assertBookable: jest.Mock };
  let manager: {
    create: jest.Mock;
    save: jest.Mock;
    query: jest.Mock;
    findOne: jest.Mock;
    update: jest.Mock;
    insert: jest.Mock;
    find: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let service: AppointmentsService;
  let scheduling: {
    driver: SchedulingDriverName;
    nationalHolidays: jest.Mock;
    reserve: jest.Mock;
    move: jest.Mock;
    release: jest.Mock;
    sweepReleases: jest.Mock;
    sweepOrphans: jest.Mock;
  };
  /** The data source's own manager, outside any transaction. */
  const outside = { outside: true };
  let dataSource: {
    transaction: jest.Mock;
    getRepository: jest.Mock;
    manager: typeof outside;
  };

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

  // An hour after the slot starts, unless a test moves it.
  let now: Date;

  beforeEach(() => {
    now = new Date('2026-12-07T14:00:00.000Z');
    appointments = createRepositoryMock<Appointment>();
    patients = createRepositoryMock<Patient>();
    notices = { confirmed: jest.fn(), cancelled: jest.fn() };
    references = {
      patient: jest.fn().mockResolvedValue({ id: 'patient-1' }),
      holdPatient: jest.fn().mockResolvedValue(undefined),
      holdClinic: jest.fn().mockResolvedValue(undefined),
      professional: jest.fn().mockResolvedValue({ id: 'pro-1' }),
    };
    types = createRepositoryMock<AppointmentType>();
    availability = { assertBookable: jest.fn().mockResolvedValue(undefined) };
    manager = {
      create: jest.fn((_entity: unknown, input: object) => ({ ...input })),
      save: jest.fn((entity: { id?: string }) =>
        Promise.resolve({ ...entity, id: entity.id ?? 'apt-new' }),
      ),
      query: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(existing()),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      insert: jest.fn().mockResolvedValue({}),
      find: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn(() => appointments.queryBuilder),
    };
    scheduling = {
      driver: SchedulingDriverName.Local,
      nationalHolidays: jest.fn().mockResolvedValue([]),
      reserve: jest.fn().mockResolvedValue(undefined),
      move: jest.fn().mockResolvedValue(undefined),
      release: jest.fn().mockResolvedValue(undefined),
      sweepReleases: jest.fn().mockResolvedValue(0),
      sweepOrphans: jest.fn().mockResolvedValue(0),
    };
    dataSource = {
      manager: outside,
      transaction: jest.fn((work: (m: typeof manager) => unknown) =>
        work(manager),
      ),
      getRepository: jest.fn(() => ({
        findOne: jest
          .fn()
          .mockResolvedValue({ id: 'clinic-a', timeZone: 'America/Manaus' }),
      })),
    };
    service = new AppointmentsService(
      asRepository(appointments),
      asRepository(patients),
      asRepository(types),
      notices as unknown as PatientNotices,
      references as unknown as ClinicReferences,
      availability as unknown as AvailabilityService,
      dataSource as unknown as DataSource,
      scheduling,
      () => now,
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
      expect(availability.assertBookable).not.toHaveBeenCalled();
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('rejects a slot that ends before it starts', async () => {
      await expect(
        service.create(
          { ...slot, endTime: '2026-12-07T12:00:00.000Z' },
          'clinic-a',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('checks availability inside the same transaction that saves', async () => {
      await service.create(slot, 'clinic-a');

      expect(availability.assertBookable).toHaveBeenCalledWith(
        manager,
        'clinic-a',
        {
          professionalId: 'pro-1',
          start: new Date(slot.startTime),
          end: new Date(slot.endTime),
        },
      );
      expect(manager.save).toHaveBeenCalled();
    });

    it('does not save when the professional is full', async () => {
      availability.assertBookable.mockRejectedValueOnce(
        new ConflictException('Horário lotado'),
      );

      await expect(service.create(slot, 'clinic-a')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('refuses to book a room that is already taken', async () => {
      appointments.queryBuilder.getOne.mockResolvedValueOnce(
        existing({ professionalId: 'pro-2' }),
      );

      await expect(
        service.create({ ...slot, roomId: 'room-1' }, 'clinic-a'),
      ).rejects.toThrow('sala já está ocupada');
      expect(manager.query).toHaveBeenCalledWith(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        ['room:room-1'],
      );
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('derives the end from the appointment type duration', async () => {
      types.findOne.mockResolvedValue({ id: 'type-1', durationMinutes: 45 });

      const created = await service.create(
        { ...slot, endTime: undefined, appointmentTypeId: 'type-1' },
        'clinic-a',
      );

      expect(types.findOne).toHaveBeenCalledWith({
        where: { id: 'type-1', clinicId: 'clinic-a', isActive: true },
      });
      expect(created.endTime).toEqual(new Date('2026-12-07T13:45:00.000Z'));
    });

    it('requires an end or an appointment type', async () => {
      await expect(
        service.create({ ...slot, endTime: undefined }, 'clinic-a'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("rejects another clinic's appointment type", async () => {
      await expect(
        service.create(
          { ...slot, endTime: undefined, appointmentTypeId: 'type-x' },
          'clinic-a',
        ),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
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
      manager.findOne.mockResolvedValue(existing({ status: from }));

      const saved = await service.changeStatus(
        'apt-1',
        { status: to },
        'clinic-a',
        'user-1',
      );

      expect(saved.status).toBe(to);
    });

    it.each([
      [AppointmentStatus.PENDING, AppointmentStatus.COMPLETED],
      [AppointmentStatus.COMPLETED, AppointmentStatus.CANCELLED],
      [AppointmentStatus.CANCELLED, AppointmentStatus.CONFIRMED],
    ])('blocks %s → %s', async (from, to) => {
      manager.findOne.mockResolvedValue(existing({ status: from }));

      await expect(
        service.changeStatus('apt-1', { status: to }, 'clinic-a', 'user-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(manager.update).not.toHaveBeenCalled();
    });

    it.each([AppointmentStatus.COMPLETED, AppointmentStatus.NO_SHOW])(
      'refuses %s before the session starts and accepts it from the start',
      async (status) => {
        manager.findOne.mockResolvedValue(
          existing({ status: AppointmentStatus.CONFIRMED }),
        );
        now = new Date('2026-12-07T12:59:59.999Z');

        await expect(
          service.changeStatus('apt-1', { status }, 'clinic-a', 'user-1'),
        ).rejects.toThrow(/ainda não começou/);
        expect(manager.update).not.toHaveBeenCalled();

        now = new Date(slot.startTime);
        const saved = await service.changeStatus(
          'apt-1',
          { status },
          'clinic-a',
          'user-1',
        );
        expect(saved.status).toBe(status);
      },
    );

    it('still confirms and cancels a session in the future', async () => {
      now = new Date('2026-12-01T12:00:00.000Z');
      manager.findOne.mockResolvedValue(existing());
      await service.changeStatus(
        'apt-1',
        { status: AppointmentStatus.CONFIRMED },
        'clinic-a',
        'user-1',
      );
      manager.findOne.mockResolvedValue(
        existing({ status: AppointmentStatus.CONFIRMED }),
      );
      await service.changeStatus(
        'apt-1',
        { status: AppointmentStatus.CANCELLED },
        'clinic-a',
        'user-1',
      );
      expect(manager.update).toHaveBeenCalledTimes(2);
    });

    it('reads the status under a row lock and writes only the status and its mark', async () => {
      manager.findOne.mockResolvedValue(existing());

      await service.changeStatus(
        'apt-1',
        { status: AppointmentStatus.CONFIRMED },
        'clinic-a',
        'user-1',
      );

      expect(manager.findOne).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
      );
      expect(manager.update).toHaveBeenCalledWith(
        expect.anything(),
        { id: 'apt-1', clinicId: 'clinic-a' },
        {
          status: AppointmentStatus.CONFIRMED,
          outcomeAt: null,
          outcomeBy: null,
        },
      );
      expect(manager.insert).toHaveBeenCalledWith(expect.anything(), {
        clinicId: 'clinic-a',
        appointmentId: 'apt-1',
        fromStatus: AppointmentStatus.PENDING,
        toStatus: AppointmentStatus.CONFIRMED,
        undo: false,
        userId: 'user-1',
      });
    });

    it('stamps when and by whom an outcome was marked', async () => {
      manager.findOne.mockResolvedValue(
        existing({ status: AppointmentStatus.CONFIRMED }),
      );
      now = new Date('2026-12-07T13:20:00.000Z');

      const saved = await service.changeStatus(
        'apt-1',
        { status: AppointmentStatus.COMPLETED },
        'clinic-a',
        'user-1',
      );

      expect(saved.outcomeAt).toEqual(now);
      expect(saved.outcomeBy).toBe('user-1');
    });

    it('tells the patient about a confirmation and a cancellation', async () => {
      appointments.findOne.mockResolvedValue(existing());
      for (const status of [
        AppointmentStatus.CONFIRMED,
        AppointmentStatus.CANCELLED,
      ]) {
        await service.changeStatus('apt-1', { status }, 'clinic-a', 'user-1');
      }
      const booking: unknown = expect.objectContaining({ id: 'apt-1' });
      expect(notices.confirmed).toHaveBeenCalledWith(booking);
      expect(notices.cancelled).toHaveBeenCalledWith(booking);
    });
  });

  describe('undoOutcome', () => {
    const markedAt = new Date('2026-12-07T13:20:00.000Z');
    const marked = (status = AppointmentStatus.COMPLETED) =>
      existing({ status, outcomeAt: markedAt, outcomeBy: 'user-2' });
    const shown = (appointment: Appointment) => {
      appointments.findOne.mockResolvedValue(appointment);
      manager.findOne.mockResolvedValue(appointment);
    };

    it.each([AppointmentStatus.COMPLETED, AppointmentStatus.NO_SHOW])(
      'confirms a %s session again within 15 minutes and logs it as an undo',
      async (status) => {
        shown(marked(status));
        now = new Date(markedAt.getTime() + 15 * 60_000);

        const saved = await service.undoOutcome('apt-1', 'clinic-a', 'user-1');

        expect(saved).toMatchObject({
          status: AppointmentStatus.CONFIRMED,
          outcomeAt: null,
          outcomeBy: null,
        });
        expect(manager.insert).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            fromStatus: status,
            toStatus: AppointmentStatus.CONFIRMED,
            undo: true,
            userId: 'user-1',
          }),
        );
      },
    );

    it('refuses after the window, without a mark, or for another status (409)', async () => {
      now = new Date(markedAt.getTime() + 15 * 60_000 + 1);
      shown(marked());
      await expect(
        service.undoOutcome('apt-1', 'clinic-a', 'user-1'),
      ).rejects.toThrow(/prazo para desfazer acabou/);

      now = markedAt;
      shown(existing({ status: AppointmentStatus.COMPLETED, outcomeAt: null }));
      await expect(
        service.undoOutcome('apt-1', 'clinic-a', 'user-1'),
      ).rejects.toThrow(/não tem marcação registrada/);

      shown(existing({ status: AppointmentStatus.CONFIRMED }));
      await expect(
        service.undoOutcome('apt-1', 'clinic-a', 'user-1'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(manager.update).not.toHaveBeenCalled();
      expect(manager.insert).not.toHaveBeenCalled();
    });

    it('keeps a session whose note is already signed (409)', async () => {
      now = markedAt;
      shown(marked());
      manager.find.mockResolvedValue([
        { id: 'evo-1', status: RecordStatus.SIGNED },
      ]);

      await expect(
        service.undoOutcome('apt-1', 'clinic-a', 'user-1'),
      ).rejects.toThrow(/assinada no prontuário/);
      // Read under a lock, so a signature committing meanwhile is seen.
      expect(manager.find).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ lock: { mode: 'pessimistic_read' } }),
      );
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('gives a no-show its hour back only if the hour is still free (409)', async () => {
      now = markedAt;
      shown(marked(AppointmentStatus.NO_SHOW));
      availability.assertBookable.mockRejectedValueOnce(
        new ConflictException('Horário lotado'),
      );

      await expect(
        service.undoOutcome('apt-1', 'clinic-a', 'user-1'),
      ).rejects.toThrow(/já foi ocupado por outro atendimento/);
      expect(availability.assertBookable).toHaveBeenCalledWith(
        manager,
        'clinic-a',
        expect.objectContaining({ excludeAppointmentId: 'apt-1' }),
      );
      expect(manager.update).not.toHaveBeenCalled();

      // Hours changed since the mark: still a 409, worded as an undo.
      availability.assertBookable.mockRejectedValueOnce(
        new UnprocessableEntityException('Fora da jornada do profissional'),
      );
      await expect(
        service.undoOutcome('apt-1', 'clinic-a', 'user-1'),
      ).rejects.toThrow(
        new ConflictException(
          'Não dá para devolver o horário desta sessão: Fora da jornada do profissional',
        ),
      );

      // A done session never gave its hour away: no check.
      availability.assertBookable.mockClear();
      shown(marked(AppointmentStatus.COMPLETED));
      await service.undoOutcome('apt-1', 'clinic-a', 'user-1');
      expect(availability.assertBookable).not.toHaveBeenCalled();
    });

    it('does not send the patient a confirmation again', async () => {
      now = markedAt;
      shown(marked());
      await service.undoOutcome('apt-1', 'clinic-a', 'user-1');
      expect(notices.confirmed).not.toHaveBeenCalled();
    });

    it('refuses a session whose shared-agenda booking was cancelled meanwhile (409)', async () => {
      now = markedAt;
      scheduling.driver = SchedulingDriverName.AgendaApi;
      shown({ ...marked(), agendaBookingId: null });
      await expect(
        service.undoOutcome('apt-1', 'clinic-a', 'user-1'),
      ).rejects.toThrow(/sem reserva na agenda compartilhada/);
    });
  });

  it('cancels instead of deleting', async () => {
    const result = await service.delete('apt-1', 'clinic-a', 'user-1');

    expect(result.status).toBe(AppointmentStatus.CANCELLED);
  });

  it.each([AppointmentStatus.COMPLETED, AppointmentStatus.NO_SHOW])(
    'keeps a %s appointment and its agenda history (409)',
    async (status) => {
      manager.findOne.mockResolvedValue(existing({ status }));

      await expect(
        service.delete('apt-1', 'clinic-a', 'user-1'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(scheduling.release).not.toHaveBeenCalled();
      expect(manager.update).not.toHaveBeenCalled();
    },
  );

  it('cancelling twice is a no-op', async () => {
    manager.findOne.mockResolvedValue(
      existing({ status: AppointmentStatus.CANCELLED }),
    );

    const result = await service.delete('apt-1', 'clinic-a', 'user-1');

    expect(result.status).toBe(AppointmentStatus.CANCELLED);
    expect(scheduling.release).not.toHaveBeenCalled();
  });

  describe('agenda port', () => {
    it('reserves the saved appointment inside the booking transaction', async () => {
      await service.create(slot, 'clinic-a');

      expect(scheduling.reserve).toHaveBeenCalledWith(manager, 'clinic-a', [
        {
          appointmentId: 'apt-new',
          professionalId: 'pro-1',
          start: new Date(slot.startTime),
          end: new Date(slot.endTime),
        },
      ]);
      expect(manager.save.mock.invocationCallOrder[0]).toBeLessThan(
        scheduling.reserve.mock.invocationCallOrder[0],
      );
    });

    it('fails the booking when the shared agenda refuses the slot', async () => {
      scheduling.reserve.mockRejectedValueOnce(new ConflictException());

      await expect(service.create(slot, 'clinic-a')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('tells the port about a move before writing the new time', async () => {
      appointments.findOne.mockResolvedValue(existing());
      manager.findOne.mockResolvedValue(existing());

      await service.update(
        'apt-1',
        { startTime: '2026-12-08T17:00:00.000Z' },
        'clinic-a',
      );

      expect(scheduling.move).toHaveBeenCalledWith(manager, 'clinic-a', [
        {
          appointmentId: 'apt-1',
          professionalId: 'pro-1',
          start: new Date('2026-12-08T17:00:00.000Z'),
          end: new Date('2026-12-08T18:00:00.000Z'),
        },
      ]);
      expect(scheduling.move.mock.invocationCallOrder[0]).toBeLessThan(
        manager.update.mock.invocationCallOrder[0],
      );
    });

    it('does not touch the agenda for an edit that keeps the time', async () => {
      appointments.findOne.mockResolvedValue(existing());

      await service.update('apt-1', { notes: 'Trazer exames' }, 'clinic-a');

      expect(scheduling.move).not.toHaveBeenCalled();
    });

    it('frees the slot when the appointment is cancelled, and only then', async () => {
      appointments.findOne.mockResolvedValue(existing());
      await service.delete('apt-1', 'clinic-a', 'user-1');
      // After the commit, with the manager outside the transaction.
      expect(scheduling.release).toHaveBeenCalledWith(outside, 'clinic-a', [
        'apt-1',
      ]);
      expect(manager.update.mock.invocationCallOrder[0]).toBeLessThan(
        scheduling.release.mock.invocationCallOrder[0],
      );

      scheduling.release.mockClear();
      appointments.findOne.mockResolvedValue(existing());
      await service.changeStatus(
        'apt-1',
        { status: AppointmentStatus.CONFIRMED },
        'clinic-a',
        'user-1',
      );
      expect(scheduling.release).not.toHaveBeenCalled();
    });

    it('never frees the slot in the shared agenda when the cancellation rolls back', async () => {
      dataSource.transaction.mockImplementationOnce(
        async (work: (m: typeof manager) => unknown) => {
          await work(manager);
          throw new Error('commit failed');
        },
      );

      await expect(
        service.delete('apt-1', 'clinic-a', 'user-1'),
      ).rejects.toThrow('commit failed');
      expect(scheduling.release).not.toHaveBeenCalled();
    });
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

    it('edits notes without re-checking the agenda, even with the same times resent', async () => {
      appointments.findOne.mockResolvedValue(existing());

      await service.update(
        'apt-1',
        {
          notes: 'Trazer exames',
          startTime: slot.startTime,
          endTime: slot.endTime,
        },
        'clinic-a',
      );

      expect(availability.assertBookable).not.toHaveBeenCalled();
      expect(manager.update).toHaveBeenCalledWith(
        Appointment,
        { id: 'apt-1', clinicId: 'clinic-a' },
        expect.objectContaining({ notes: 'Trazer exames' }),
      );
    });

    it('keeps the duration when only the start moves and ignores itself', async () => {
      appointments.findOne.mockResolvedValue(existing());

      const saved = await service.update(
        'apt-1',
        { startTime: '2026-12-08T17:00:00.000Z' },
        'clinic-a',
      );

      expect(availability.assertBookable).toHaveBeenCalledWith(
        manager,
        'clinic-a',
        {
          professionalId: 'pro-1',
          start: new Date('2026-12-08T17:00:00.000Z'),
          end: new Date('2026-12-08T18:00:00.000Z'),
          excludeAppointmentId: 'apt-1',
        },
      );
      expect(saved.endTime).toEqual(new Date('2026-12-08T18:00:00.000Z'));
    });

    it('re-checks the new professional when the appointment changes hands', async () => {
      appointments.findOne.mockResolvedValue(existing());

      await service.update('apt-1', { professionalId: 'pro-2' }, 'clinic-a');

      expect(availability.assertBookable).toHaveBeenCalledWith(
        manager,
        'clinic-a',
        expect.objectContaining({ professionalId: 'pro-2' }),
      );
    });

    it('refuses to move a cancelled appointment', async () => {
      appointments.findOne.mockResolvedValue(
        existing({ status: AppointmentStatus.CANCELLED }),
      );

      await expect(
        service.update(
          'apt-1',
          { startTime: '2026-12-08T17:00:00.000Z' },
          'clinic-a',
        ),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('does not revive an appointment cancelled while the move waited for the lock', async () => {
      appointments.findOne.mockResolvedValue(existing());
      manager.findOne.mockResolvedValue(
        existing({ status: AppointmentStatus.CANCELLED }),
      );

      await expect(
        service.update(
          'apt-1',
          { startTime: '2026-12-08T17:00:00.000Z' },
          'clinic-a',
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(manager.findOne).toHaveBeenCalledWith(Appointment, {
        where: { id: 'apt-1', clinicId: 'clinic-a' },
        lock: { mode: 'pessimistic_write' },
      });
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('checks the appointment type even when the end is given', async () => {
      appointments.findOne.mockResolvedValue(existing());

      await expect(
        service.update(
          'apt-1',
          { appointmentTypeId: 'type-x', endTime: '2026-12-07T14:30:00.000Z' },
          'clinic-a',
        ),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    });
  });
});
