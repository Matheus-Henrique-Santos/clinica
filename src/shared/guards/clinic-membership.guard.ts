import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpStatus,
} from '@nestjs/common';
import { UserRole } from '../../modules/auth/entities/user.entity';
import type { AuthenticatedRequest } from '../types/authenticated-user';

/** Roles that work inside a clinic. Patients have no access to its routes. */
const STAFF = new Set<UserRole>([
  UserRole.CLINIC_OWNER,
  UserRole.PROFESSIONAL,
  UserRole.RECEPTIONIST,
]);

/**
 * Allows the request only when the `:clinicId` route parameter matches the
 * clinic the authenticated user belongs to and the user is part of its staff
 * (admins bypass the check). Patient accounts also carry a clinicId (they
 * are linked when the clinic registers them), so membership alone is not
 * enough: without the role check a patient could list every patient of
 * the clinic.
 *
 * An account that no longer belongs to any clinic (the clinic was closed, or
 * the owner took it out of the team) is told so with the code `no_clinic`:
 * the web app, opened before that, reloads the user and shows why instead of
 * a generic error.
 */
@Injectable()
export class ClinicMembershipGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    const clinicIdParam = request.params?.clinicId;

    if (!user) {
      throw new ForbiddenException('Usuário não autenticado');
    }

    if (user.role === UserRole.ADMIN) {
      return true;
    }

    if (!user.clinicId) {
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        error: 'Forbidden',
        code: 'no_clinic',
        message: 'Você não faz mais parte desta clínica',
      });
    }

    if (!clinicIdParam || user.clinicId !== clinicIdParam) {
      throw new ForbiddenException('Você não tem acesso a esta clínica');
    }

    if (!STAFF.has(user.role)) {
      throw new ForbiddenException('Você não tem acesso a esta clínica');
    }

    return true;
  }
}
