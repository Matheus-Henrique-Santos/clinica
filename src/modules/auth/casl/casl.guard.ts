import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AbilitiesFactory, AppSubject } from './abilities.factory';
import { CHECK_ABILITY, RequiredRule } from './check-ability.decorator';
import type { AuthenticatedRequest } from '../../../shared/types/authenticated-user';

@Injectable()
export class CaslGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rules = this.reflector.get<RequiredRule[] | undefined>(
      CHECK_ABILITY,
      context.getHandler(),
    );

    if (!rules) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Usuário não autenticado');
    }

    const ability = AbilitiesFactory.createForUser(user);

    for (const rule of rules) {
      const subject = await this.resolveSubject(rule, request);

      if (!ability.can(rule.action, subject)) {
        throw new ForbiddenException(
          'Você não tem permissão para executar esta ação',
        );
      }
    }

    return true;
  }

  private resolveSubject(
    rule: RequiredRule,
    request: AuthenticatedRequest,
  ): AppSubject | Promise<AppSubject> {
    return rule.getSubject ? rule.getSubject(request) : rule.subject;
  }
}
