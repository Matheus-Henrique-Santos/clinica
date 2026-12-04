import { ConflictException } from '@nestjs/common';
import { ProfessionalsService } from './professionals.service';
import { Professional } from '../../entities/professional.entity';
import { User, UserRole } from '../../../auth/entities/user.entity';
import {
  asRepository,
  createRepositoryMock,
  RepositoryMock,
} from '../../../../shared/testing/mock-repository';

describe('ProfessionalsService', () => {
  let professionals: RepositoryMock<Professional>;
  let users: RepositoryMock<User>;
  let service: ProfessionalsService;

  const dto = {
    firstName: 'Rafael',
    lastName: 'Souza',
    specialty: 'Fisioterapia ortopédica',
    email: 'rafael@example.com',
  };

  beforeEach(() => {
    professionals = createRepositoryMock<Professional>();
    users = createRepositoryMock<User>();
    service = new ProfessionalsService(
      asRepository(professionals),
      asRepository(users),
    );
  });

  it('creates a professional login with a temporary password', async () => {
    const result = await service.create(dto, 'clinic-a');

    expect(users.save).toHaveBeenCalledWith(
      expect.objectContaining({
        role: UserRole.PROFESSIONAL,
        clinicId: 'clinic-a',
      }),
    );
    expect(result.tempPassword).toMatch(/^[0-9a-f]{12}$/);
  });

  it('promotes a free patient account and binds it to the clinic', async () => {
    users.findOne.mockResolvedValue({
      id: 'user-7',
      role: UserRole.PATIENT,
      clinicId: null,
    });

    await service.create(dto, 'clinic-a');

    expect(users.update).toHaveBeenCalledWith('user-7', {
      clinicId: 'clinic-a',
      role: UserRole.PROFESSIONAL,
    });
  });

  it('keeps the role of an owner registering themself in their own clinic', async () => {
    users.findOne.mockResolvedValue({
      id: 'owner-a',
      role: UserRole.CLINIC_OWNER,
      clinicId: 'clinic-a',
    });

    await service.create(dto, 'clinic-a');

    expect(users.update).toHaveBeenCalledWith('owner-a', {
      clinicId: 'clinic-a',
    });
  });

  it.each([
    ['owner of another clinic', UserRole.CLINIC_OWNER, 'clinic-b'],
    ['professional of another clinic', UserRole.PROFESSIONAL, 'clinic-b'],
    ['platform admin', UserRole.ADMIN, null],
  ])('refuses to take over the account of a %s', async (_, role, clinicId) => {
    users.findOne.mockResolvedValue({ id: 'victim', role, clinicId });

    await expect(service.create(dto, 'clinic-a')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(users.update).not.toHaveBeenCalled();
    expect(professionals.save).not.toHaveBeenCalled();
  });

  it('resolves userId before e-mail and applies the same rule', async () => {
    users.findOne.mockResolvedValue({
      id: 'victim',
      role: UserRole.RECEPTIONIST,
      clinicId: 'clinic-b',
    });

    await expect(
      service.create(
        { ...dto, userId: '0b5e7f0e-6a55-4d55-9a0a-3f1a9b1e2c11' },
        'clinic-a',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(users.findOne).toHaveBeenCalledWith({
      where: { id: '0b5e7f0e-6a55-4d55-9a0a-3f1a9b1e2c11' },
    });
  });
});
