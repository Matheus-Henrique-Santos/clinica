import {
  ExecutionContext,
  ForbiddenException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { ALLOW_TEMPORARY_PASSWORD } from '../decorators/allow-temporary-password.decorator';
import type { AuthenticatedRequest } from '../types/authenticated-user';

/**
 * A valid token, opened with a password only its owner knows. The clinic owner
 * hands out the first one, and with it could sign records as the professional:
 * until it is changed, it opens nothing but the routes that change it.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!(await super.canActivate(context))) return false;

    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const allowed = this.reflector.getAllAndOverride<boolean | undefined>(
      ALLOW_TEMPORARY_PASSWORD,
      [context.getHandler(), context.getClass()],
    );
    if (user?.mustChangePassword && !allowed) {
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        error: 'Forbidden',
        code: 'password_change_required',
        message: 'Sua senha é provisória. Crie a sua para continuar.',
      });
    }
    return true;
  }
}
