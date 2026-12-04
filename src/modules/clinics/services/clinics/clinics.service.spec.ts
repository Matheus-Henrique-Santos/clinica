import { NotFoundException } from '@nestjs/common';
import { ClinicsService } from './clinics.service';
import { Clinic } from '../../entities/clinic.entity';
import { User, UserRole } from '../../../auth/entities/user.entity';
import {
  asRepository,
  createRepositoryMock,
  RepositoryMock,
} from '../../../../shared/testing/mock-repository';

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
      'user-1',
    );

    expect(clinic).toMatchObject({ ownerUserId: 'user-1', isActive: true });
    expect(users.update).toHaveBeenCalledWith('user-1', {
      clinicId: clinic.id,
      role: UserRole.CLINIC_OWNER,
    });
  });

  it("answers 404 for a clinic the user doesn't own", async () => {
    await expect(
      service.findById('clinic-a', 'intruder'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(clinics.findOne).toHaveBeenCalledWith({
      where: { id: 'clinic-a', ownerUserId: 'intruder' },
    });
  });
});
