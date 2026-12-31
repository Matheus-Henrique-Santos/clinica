import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ClinicMembershipGuard } from './clinic-membership.guard';
import { UserRole } from '../../modules/auth/entities/user.entity';
import type { AuthenticatedUser } from '../types/authenticated-user';

function contextFor(
  user: Partial<AuthenticatedUser> | undefined,
  params: Record<string, string>,
): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user, params }) }),
  } as unknown as ExecutionContext;
}

describe('ClinicMembershipGuard', () => {
  const guard = new ClinicMembershipGuard();

  it('lets members reach routes of their own clinic', () => {
    const context = contextFor(
      { role: UserRole.RECEPTIONIST, clinicId: 'clinic-a' },
      { clinicId: 'clinic-a' },
    );

    expect(guard.canActivate(context)).toBe(true);
  });

  it.each([
    ['another clinic', { role: UserRole.CLINIC_OWNER, clinicId: 'clinic-a' }],
    ['no clinic yet', { role: UserRole.PROFESSIONAL, clinicId: null }],
  ])('blocks a user bound to %s', (_case, user) => {
    expect(() =>
      guard.canActivate(contextFor(user, { clinicId: 'clinic-b' })),
    ).toThrow(ForbiddenException);
  });

  it('tells an account without a clinic, as after the clinic is closed, why', () => {
    const context = contextFor(
      { role: UserRole.PATIENT, clinicId: null },
      { clinicId: 'clinic-a' },
    );

    expect.assertions(2);
    try {
      guard.canActivate(context);
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        code: 'no_clinic',
      });
    }
  });

  it('does not use that code for a member of another clinic', () => {
    const context = contextFor(
      { role: UserRole.CLINIC_OWNER, clinicId: 'clinic-a' },
      { clinicId: 'clinic-b' },
    );

    expect.assertions(1);
    try {
      guard.canActivate(context);
    } catch (error) {
      expect((error as ForbiddenException).getResponse()).not.toMatchObject({
        code: 'no_clinic',
      });
    }
  });

  it('blocks a patient account linked to the same clinic', () => {
    const context = contextFor(
      { role: UserRole.PATIENT, clinicId: 'clinic-a' },
      { clinicId: 'clinic-a' },
    );

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('blocks anonymous requests', () => {
    expect(() =>
      guard.canActivate(contextFor(undefined, { clinicId: 'clinic-a' })),
    ).toThrow(ForbiddenException);
  });

  it('lets platform admins through', () => {
    const context = contextFor(
      { role: UserRole.ADMIN, clinicId: null },
      { clinicId: 'clinic-b' },
    );

    expect(guard.canActivate(context)).toBe(true);
  });
});
