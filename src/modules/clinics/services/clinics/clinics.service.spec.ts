import { ConflictException, NotFoundException } from '@nestjs/common';
import { IsNull } from 'typeorm';
import { ClinicsService } from './clinics.service';
import { Clinic } from '../../entities/clinic.entity';
import { User, UserRole } from '../../../auth/entities/user.entity';
import {
  asRepository,
  createRepositoryMock,
  RepositoryMock,
} from '../../../../shared/testing/mock-repository';
import type { AuthenticatedUser } from '../../../../shared/types/authenticated-user';

const account = (
  overrides: Partial<AuthenticatedUser> = {},
): AuthenticatedUser => ({
  id: 'user-1',
  email: 'ana@example.com',
  firstName: 'Ana',
  lastName: 'Lima',
  role: UserRole.PATIENT,
  clinicId: null,
  isActive: true,
  mustChangePassword: false,
  ...overrides,
});

describe('ClinicsService', () => {
  let clinics: RepositoryMock<Clinic>;
  let users: RepositoryMock<User>;
  let service: ClinicsService;
  let tx: {
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };

  beforeEach(() => {
    clinics = createRepositoryMock<Clinic>();
    users = createRepositoryMock<User>();
    tx = {
      create: jest.fn((_entity: unknown, input: object) => input),
      save: jest.fn((input: object) =>
        Promise.resolve({ id: 'clinic-1', ...input }),
      ),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      delete: jest.fn().mockResolvedValue({ affected: 0 }),
    };
    Object.assign(clinics, {
      manager: { transaction: (work: (m: typeof tx) => unknown) => work(tx) },
    });
    service = new ClinicsService(asRepository(clinics), asRepository(users));
  });

  it('makes the creator the owner and binds them to the new clinic', async () => {
    const clinic = await service.create(
      { name: 'Clínica Movimento' },
      account(),
    );

    expect(clinic).toMatchObject({ ownerUserId: 'user-1', isActive: true });
    expect(tx.update).toHaveBeenCalledWith(
      User,
      { id: 'user-1', clinicId: IsNull() },
      { clinicId: clinic.id, role: UserRole.CLINIC_OWNER },
    );
  });

  it('refuses when a reopening took the account meanwhile', async () => {
    tx.update.mockResolvedValueOnce({ affected: 0 });
    await expect(
      service.create({ name: 'Outra' }, account()),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses a second clinic for an account already bound to one', async () => {
    await expect(
      service.create(
        { name: 'Outra' },
        account({ role: UserRole.RECEPTIONIST, clinicId: 'clinic-a' }),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.save).not.toHaveBeenCalled();
    expect(tx.update).not.toHaveBeenCalled();
  });

  it('keeps the admin role when an admin opens a clinic', async () => {
    const clinic = await service.create(
      { name: 'Clínica Escola' },
      account({ role: UserRole.ADMIN }),
    );

    expect(tx.update).toHaveBeenCalledWith(
      User,
      { id: 'user-1', clinicId: IsNull() },
      { clinicId: clinic.id },
    );
  });

  it("answers 404 for a clinic the user doesn't own", async () => {
    await expect(
      service.findById(
        'clinic-a',
        account({
          id: 'intruder',
          role: UserRole.CLINIC_OWNER,
          clinicId: 'clinic-b',
        }),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(clinics.findOne).toHaveBeenCalledWith({
      where: { id: 'clinic-a', isActive: true, ownerUserId: 'intruder' },
    });
  });
});
