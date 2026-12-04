import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PatientsService } from './patients.service';
import { Patient } from '../../entities/patient.entity';
import { User, UserRole } from '../../../auth/entities/user.entity';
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

  it('never moves an account that belongs to another clinic', async () => {
    users.findOne.mockResolvedValue({
      id: 'owner-b',
      role: UserRole.CLINIC_OWNER,
      clinicId: 'clinic-b',
    });

    await expect(
      service.create(
        { firstName: 'Bruno', email: 'dono@clinica-b.com' },
        'clinic-a',
      ),
    ).rejects.toThrow('vinculada a outra clínica');
    expect(users.update).not.toHaveBeenCalled();
    expect(patients.save).not.toHaveBeenCalled();
  });

  it('links a free account found by e-mail to the clinic', async () => {
    users.findOne.mockResolvedValue({
      id: 'user-9',
      role: UserRole.PATIENT,
      clinicId: null,
    });

    const result = await service.create(
      { firstName: 'Carla', email: 'carla@example.com' },
      'clinic-a',
    );

    expect(users.update).toHaveBeenCalledWith('user-9', {
      clinicId: 'clinic-a',
    });
    expect(result).toMatchObject({ userId: 'user-9' });
    expect(result.tempPassword).toBeUndefined();
  });

  it('rejects an unknown userId', async () => {
    await expect(
      service.create(
        { firstName: 'Carla', userId: '0b5e7f0e-6a55-4d55-9a0a-3f1a9b1e2c11' },
        'clinic-a',
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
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
