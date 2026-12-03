import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppAbility, AbilitiesFactory } from './abilities.factory';
import { CHECK_ABILITY, RequiredRule } from './check-ability.decorator';

@Injectable()
export class CaslGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rules = this.reflector.get<RequiredRule[]>(
      CHECK_ABILITY,
      context.getHandler(),
    );

    if (!rules) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('User not found');
    }

    const ability = AbilitiesFactory.createForUser(user);

    for (const rule of rules) {
      const subject = await this.getSubject(rule, request);
      const can = ability.can(rule.action, subject);

      if (!can) {
        throw new ForbiddenException(
          `Você não tem permissão para ${rule.action} ${rule.subject}`,
        );
      }
    }

    return true;
  }

  private async getSubject(
    rule: RequiredRule,
    request: any,
  ): Promise<any> {
    if (rule.getSubject) {
      return rule.getSubject(request);
    }

    return rule.subject;
  }
}
