import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { UserRole } from '../../modules/auth/entities/user.entity';
import type { AuthenticatedRequest } from '../types/authenticated-user';

/**
 * Allows the request only when the `:clinicId` route parameter matches the
 * clinic the authenticated user belongs to (admins bypass the check).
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

    if (!clinicIdParam || !user.clinicId || user.clinicId !== clinicIdParam) {
      throw new ForbiddenException('Você não tem acesso a esta clínica');
    }

    return true;
  }
}
