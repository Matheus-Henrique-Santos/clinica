import { ConflictException, NotFoundException } from '@nestjs/common';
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

  beforeEach(() => {
    clinics = createRepositoryMock<Clinic>();
    users = createRepositoryMock<User>();
    service = new ClinicsService(asRepository(clinics), asRepository(users));
  });

  it('makes the creator the owner and binds them to the new clinic', async () => {
    const clinic = await service.create(
      { name: 'Clínica Movimento' },
      account(),
    );

    expect(clinic).toMatchObject({ ownerUserId: 'user-1', isActive: true });
    expect(users.update).toHaveBeenCalledWith('user-1', {
      clinicId: clinic.id,
      role: UserRole.CLINIC_OWNER,
    });
  });

  it('refuses a second clinic for an account already bound to one', async () => {
    await expect(
      service.create(
        { name: 'Outra' },
        account({ role: UserRole.RECEPTIONIST, clinicId: 'clinic-a' }),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(clinics.save).not.toHaveBeenCalled();
    expect(users.update).not.toHaveBeenCalled();
  });

  it('keeps the admin role when an admin opens a clinic', async () => {
    const clinic = await service.create(
      { name: 'Clínica Escola' },
      account({ role: UserRole.ADMIN }),
    );

    expect(users.update).toHaveBeenCalledWith('user-1', {
      clinicId: clinic.id,
    });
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
