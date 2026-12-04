import { UnprocessableEntityException } from '@nestjs/common';
import { EvolutionService } from './evolution.service';
import { Evolution } from '../entities/evolution.entity';
import { ClinicReferences } from '../../../shared/tenancy/clinic-references.service';
import {
  asRepository,
  createRepositoryMock,
  RepositoryMock,
} from '../../../shared/testing/mock-repository';

describe('EvolutionService', () => {
  let evolutions: RepositoryMock<Evolution>;
  let references: { appointment: jest.Mock };
  let service: EvolutionService;

  const dto = {
    appointmentId: 'apt-1',
    patientId: 'patient-1',
    professionalId: 'pro-1',
    evolutionDate: '2026-12-07',
    notes: 'Paciente relata melhora da dor lombar.',
  };

  beforeEach(() => {
    evolutions = createRepositoryMock<Evolution>();
    references = {
      appointment: jest.fn().mockResolvedValue({
        id: 'apt-1',
        patientId: 'patient-1',
        professionalId: 'pro-1',
      }),
    };
    service = new EvolutionService(
      asRepository(evolutions),
      references as unknown as ClinicReferences,
    );
  });

  it('records the evolution for an appointment of the clinic', async () => {
    const saved = await service.create(dto, 'clinic-a');

    expect(references.appointment).toHaveBeenCalledWith('clinic-a', 'apt-1');
    expect(saved).toMatchObject({
      clinicId: 'clinic-a',
      patientId: 'patient-1',
    });
  });

  it("refuses an appointment that isn't in the clinic", async () => {
    references.appointment.mockRejectedValueOnce(
      new UnprocessableEntityException(),
    );

    await expect(service.create(dto, 'clinic-a')).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(evolutions.save).not.toHaveBeenCalled();
  });

  it.each([
    ['patient', { patientId: 'patient-2' }],
    ['professional', { professionalId: 'pro-2' }],
  ])('refuses a %s that differs from the appointment', async (_, change) => {
    await expect(
      service.create({ ...dto, ...change }, 'clinic-a'),
    ).rejects.toThrow('devem ser os do agendamento');
    expect(evolutions.save).not.toHaveBeenCalled();
  });

  it('revalidates references when an update changes them', async () => {
    evolutions.findOne.mockResolvedValue({ id: 'evo-1', ...dto });

    await expect(
      service.update('evo-1', { patientId: 'patient-2' }, 'clinic-a'),
    ).rejects.toThrow('devem ser os do agendamento');
    expect(evolutions.save).not.toHaveBeenCalled();
  });
});
