import { ConflictException } from '@nestjs/common';
import { User, UserRole } from '../../modules/auth/entities/user.entity';

/**
 * A clinic may attach an existing login (as patient or professional) only when
 * that account is free or already belongs to the same clinic. Without this
 * check, typing someone's e-mail would move their account — owners included —
 * into another clinic.
 */
export function assertAccountLinkable(
  user: Pick<User, 'clinicId' | 'role'>,
  clinicId: string,
): void {
  if (user.role === UserRole.ADMIN) {
    throw new ConflictException(
      'Contas de administrador não podem ser vinculadas a uma clínica',
    );
  }

  if (user.clinicId && user.clinicId !== clinicId) {
    throw new ConflictException(
      'Este e-mail já pertence a uma conta vinculada a outra clínica',
    );
  }
}
