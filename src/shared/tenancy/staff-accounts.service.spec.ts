import { ConflictException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { EntityManager } from 'typeorm';
import { User, UserRole } from '../../modules/auth/entities/user.entity';
import { StaffAccounts } from './staff-accounts.service';

const member = {
  firstName: 'Rafael',
  lastName: 'Souza',
  email: ' Rafael@Example.com ',
};

describe('StaffAccounts', () => {
  const manager = {
    // The clinic, still open.
    findOne: jest.fn().mockResolvedValue({ id: 'clinic-a' }),
    create: jest.fn((_entity: unknown, input: object) => input),
    save: jest.fn((input: object) => Promise.resolve({ id: 'new', ...input })),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    query: jest.fn().mockResolvedValue([]),
  };
  const accounts = new StaffAccounts();
  const join = (account: Partial<User> | null, role = UserRole.PROFESSIONAL) =>
    accounts.join(
      manager as unknown as EntityManager,
      'clinic-a',
      role as UserRole.PROFESSIONAL,
      member,
      account as User | null,
    );

  beforeEach(() => jest.clearAllMocks());

  it('creates a login with a hashed temporary password', async () => {
    const { user, tempPassword } = await join(null);

    expect(tempPassword).toMatch(/^[0-9a-f]{12}$/);
    expect(await bcrypt.compare(tempPassword!, user.password)).toBe(true);
    expect(user).toMatchObject({
      email: 'rafael@example.com',
      role: UserRole.PROFESSIONAL,
      clinicId: 'clinic-a',
    });
  });

  it('hires nobody for a clinic that was closed', async () => {
    manager.findOne.mockResolvedValueOnce(null);
    await expect(join(null)).rejects.toThrow('Esta clínica foi fechada');
    expect(manager.save).not.toHaveBeenCalled();
  });

  it('gives a new password to an account that comes from outside', async () => {
    const { tempPassword } = await join({
      id: 'user-7',
      role: UserRole.PATIENT,
      clinicId: null as unknown as string,
    });

    const [, , changes] = manager.update.mock.calls[0] as [
      unknown,
      unknown,
      Partial<User>,
    ];
    expect(changes).toMatchObject({
      clinicId: 'clinic-a',
      role: UserRole.PROFESSIONAL,
      passwordChangedAt: expect.any(Date) as Date,
      mustChangePassword: true,
    });
    expect(await bcrypt.compare(tempPassword!, changes.password!)).toBe(true);
  });

  it('gives up when another clinic links the account first', async () => {
    manager.update.mockResolvedValueOnce({ affected: 0 });
    await expect(
      join({
        id: 'user-7',
        role: UserRole.PATIENT,
        clinicId: null as unknown as string,
      }),
    ).rejects.toThrow('vinculada a outra clínica');
  });

  it('keeps the role and the password of the owner', async () => {
    const result = await join({
      id: 'owner-a',
      role: UserRole.CLINIC_OWNER,
      clinicId: 'clinic-a',
    });
    expect(result.tempPassword).toBeUndefined();
    expect(manager.update).not.toHaveBeenCalled();
  });

  it('promotes a receptionist, who keeps the password', async () => {
    const result = await join({
      id: 'rita',
      role: UserRole.RECEPTIONIST,
      clinicId: 'clinic-a',
    });
    expect(result.tempPassword).toBeUndefined();
    expect(manager.update).toHaveBeenCalledWith(
      User,
      { id: 'rita', clinicId: 'clinic-a' },
      { role: UserRole.PROFESSIONAL },
    );
  });

  it.each([
    ['owner of another clinic', UserRole.CLINIC_OWNER, 'clinic-b'],
    ['professional of another clinic', UserRole.PROFESSIONAL, 'clinic-b'],
    ['platform admin', UserRole.ADMIN, null],
  ])('refuses to take over the account of a %s', async (_, role, clinicId) => {
    await expect(
      join({ id: 'victim', role, clinicId: clinicId as string }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(manager.update).not.toHaveBeenCalled();
    expect(manager.save).not.toHaveBeenCalled();
  });
});
