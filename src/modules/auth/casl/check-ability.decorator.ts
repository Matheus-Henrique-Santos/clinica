import { SetMetadata } from '@nestjs/common';

export const CHECK_ABILITY = 'check_ability';

export interface RequiredRule {
  action: string;
  subject: string | any;
  getSubject?: (request: any) => Promise<any> | any;
}

export const CheckAbility = (...rules: RequiredRule[]) =>
  SetMetadata(CHECK_ABILITY, rules);
