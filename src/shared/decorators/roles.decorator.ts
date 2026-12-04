import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '../../modules/auth/entities/user.entity';

export const ROLES_KEY = 'roles';

/** Restricts a route to the given roles (admins always pass). */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
