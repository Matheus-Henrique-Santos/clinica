import { ConflictException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PatientsService } from './patients.service';
import { Patient } from '../../entities/patient.entity';
import { User } from '../../../auth/entities/user.entity';
import {
  asRepository,
  createRepositoryMock,
  RepositoryMock,
} from '../../../../shared/testing/mock-repository';

describe('PatientsService', () => {
  let patients: RepositoryMock<Patient>;
  let users: RepositoryMock<User>;
  let service: PatientsService;

  beforeEach(() => {
    patients = createRepositoryMock<Patient>();
    users = createRepositoryMock<User>();
    service = new PatientsService(asRepository(patients), asRepository(users));
  });

  it('creates a login with a hashed temporary password for new e-mails', async () => {
    const result = await service.create(
      { firstName: 'Carla', email: 'carla@example.com' },
      'clinic-a',
    );

    const [account] = users.save.mock.calls[0] as [User];
    expect(result.tempPassword).toMatch(/^[0-9a-f]{12}$/);
    expect(
      await bcrypt.compare(result.tempPassword as string, account.password),
    ).toBe(true);
    expect(result).toMatchObject({ clinicId: 'clinic-a', isActive: true });
  });

  it('refuses to register the same person twice in a clinic', async () => {
    users.findOne.mockResolvedValue({ id: 'user-9' });
    patients.findOne.mockResolvedValue({ id: 'patient-9' });

    await expect(
      service.create(
        { firstName: 'Carla', email: 'carla@example.com' },
        'clinic-a',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(patients.save).not.toHaveBeenCalled();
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
