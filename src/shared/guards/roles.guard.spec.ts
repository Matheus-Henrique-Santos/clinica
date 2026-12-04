import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../../modules/auth/entities/user.entity';
import { RolesGuard } from './roles.guard';

function contextFor(role: UserRole | undefined): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({
      getRequest: () => ({ user: role ? { role } : undefined }),
    }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const guardFor = (roles: UserRole[] | undefined) => {
    const reflector = {
      getAllAndOverride: () => roles,
    } as unknown as Reflector;
    return new RolesGuard(reflector);
  };

  it('lets every member through routes without @Roles', () => {
    expect(guardFor(undefined).canActivate(contextFor(UserRole.PATIENT))).toBe(
      true,
    );
  });

  it('allows listed roles and admins', () => {
    const guard = guardFor([UserRole.CLINIC_OWNER]);
    expect(guard.canActivate(contextFor(UserRole.CLINIC_OWNER))).toBe(true);
    expect(guard.canActivate(contextFor(UserRole.ADMIN))).toBe(true);
  });

  it('refuses other roles', () => {
    expect(() =>
      guardFor([UserRole.CLINIC_OWNER]).canActivate(
        contextFor(UserRole.PROFESSIONAL),
      ),
    ).toThrow(ForbiddenException);
  });
});
