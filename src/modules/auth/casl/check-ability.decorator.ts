import { SetMetadata } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../../shared/types/authenticated-user';
import type { AppSubject } from './abilities.factory';

export const CHECK_ABILITY = 'check_ability';

export interface RequiredRule {
  action: string;
  subject: AppSubject;
  getSubject?: (
    request: AuthenticatedRequest,
  ) => AppSubject | Promise<AppSubject>;
}

export const CheckAbility = (...rules: RequiredRule[]) =>
  SetMetadata(CHECK_ABILITY, rules);
