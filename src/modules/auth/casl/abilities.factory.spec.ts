import { subject } from '@casl/ability';
import { AbilitiesFactory } from './abilities.factory';
import { UserRole } from '../entities/user.entity';

const user = (role: UserRole, id = 'user-1', clinicId = 'clinic-a') => ({
  id,
  role,
  clinicId,
});

describe('AbilitiesFactory', () => {
  it('lets clinic owners manage patients of their clinic only', () => {
    const ability = AbilitiesFactory.createForUser(user(UserRole.CLINIC_OWNER));

    expect(
      ability.can('update', subject('Patient', { clinicId: 'clinic-a' })),
    ).toBe(true);
    expect(
      ability.can('update', subject('Patient', { clinicId: 'clinic-b' })),
    ).toBe(false);
  });

  it('only lets owners change the clinic they own', () => {
    const ability = AbilitiesFactory.createForUser(
      user(UserRole.CLINIC_OWNER, 'owner-1'),
    );

    expect(
      ability.can('update', subject('Clinic', { ownerUserId: 'owner-1' })),
    ).toBe(true);
    expect(
      ability.can('delete', subject('Clinic', { ownerUserId: 'owner-2' })),
    ).toBe(false);
  });

  it('keeps receptionists away from clinical records and clinic settings', () => {
    const ability = AbilitiesFactory.createForUser(user(UserRole.RECEPTIONIST));

    expect(
      ability.can('create', subject('Appointment', { clinicId: 'clinic-a' })),
    ).toBe(true);
    expect(
      ability.can('read', subject('Evolution', { clinicId: 'clinic-a' })),
    ).toBe(false);
    expect(ability.can('update', subject('Clinic', { id: 'clinic-a' }))).toBe(
      false,
    );
  });

  it('lets professionals update only their own appointments', () => {
    const ability = AbilitiesFactory.createForUser(
      user(UserRole.PROFESSIONAL, 'pro-1'),
    );

    expect(
      ability.can(
        'update',
        subject('Appointment', { professionalId: 'pro-1' }),
      ),
    ).toBe(true);
    expect(
      ability.can(
        'update',
        subject('Appointment', { professionalId: 'pro-2' }),
      ),
    ).toBe(false);
  });

  it('limits patients to their own data', () => {
    const ability = AbilitiesFactory.createForUser(
      user(UserRole.PATIENT, 'patient-user'),
    );

    expect(
      ability.can('read', subject('Patient', { userId: 'patient-user' })),
    ).toBe(true);
    expect(
      ability.can('read', subject('Patient', { userId: 'someone-else' })),
    ).toBe(false);
    expect(ability.can('create', 'Clinic')).toBe(false);
  });

  it('grants everything to platform admins', () => {
    const ability = AbilitiesFactory.createForUser(user(UserRole.ADMIN));

    expect(ability.can('manage', 'all')).toBe(true);
  });
});
