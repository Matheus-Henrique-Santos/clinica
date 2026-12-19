import { NotFoundException } from '@nestjs/common';
import { PatientsService } from './patients.service';
import { Patient } from '../../entities/patient.entity';
import {
  asRepository,
  createRepositoryMock,
  RepositoryMock,
} from '../../../../shared/testing/mock-repository';

describe('PatientsService', () => {
  let patients: RepositoryMock<Patient>;
  let service: PatientsService;

  beforeEach(() => {
    patients = createRepositoryMock<Patient>();
    service = new PatientsService(asRepository(patients));
  });

  it('registers the patient without creating a login', async () => {
    const result = await service.create(
      { firstName: 'Carla', email: 'carla@example.com' },
      'clinic-a',
    );
    expect(result).toMatchObject({
      clinicId: 'clinic-a',
      isActive: true,
      email: 'carla@example.com',
    });
  });

  it('never finds patients of another clinic', async () => {
    await expect(
      service.findById('patient-1', 'clinic-b'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(patients.findOne).toHaveBeenCalledWith({
      where: { id: 'patient-1', clinicId: 'clinic-b' },
    });
  });
});
