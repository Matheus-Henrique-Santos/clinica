import { ConflictException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { EntityManager, IsNull } from 'typeorm';
import { Clinic } from '../../modules/clinics/entities/clinic.entity';
import { User, UserRole } from '../../modules/auth/entities/user.entity';
import { isUniqueViolation } from '../database/unique-violation';
import { assertAccountLinkable } from './account-linking';
import type { TempPasswordDto } from './temp-password.dto';

export interface StaffMember {
  firstName: string;
  lastName: string;
  email: string;
}

export interface JoinedAccount {
  user: User;
  /** Absent when the person was already part of this clinic's staff. */
  tempPassword?: string;
}

/**
 * A login that another clinic takes in had its password handed out by that
 * clinic's owner: from then on it neither goes back to a clinic closed before
 * when it reopens nor reopens one it owned.
 */
export async function forgetClosedClinics(
  manager: EntityManager,
  userId: string,
): Promise<void> {
  await manager.query(
    `DELETE FROM "clinic_closure_members" WHERE "userId" = $1::uuid`,
    [userId],
  );
  await manager.query(
    `UPDATE "clinics" SET "closedAt" = NULL, "closedBy" = NULL
     WHERE "ownerUserId" = $1::text AND NOT "isActive" AND "closedAt" IS NOT NULL`,
    [userId],
  );
}

/**
 * What happens to a login when someone joins or leaves the staff of a clinic.
 *
 * Nobody confirms an e-mail when signing up, so an account found by e-mail may
 * have been opened by someone else, or still have a password that a former
 * clinic handed out. Whoever joins therefore always gets a new password, given
 * in person by the owner, and every session open until then stops working.
 * The owner knows that password, so it only serves to create one's own.
 */
@Injectable()
export class StaffAccounts {
  /** By e-mail, whatever the case; the exact spelling first if two exist. */
  findByEmail(manager: EntityManager, email: string): Promise<User | null> {
    return manager
      .createQueryBuilder(User, 'user')
      .where('lower(user.email) = lower(:email)', { email: email.trim() })
      .orderBy('CASE WHEN user.email = :email THEN 0 ELSE 1 END')
      .limit(1)
      .getOne();
  }

  /** Has to run inside a transaction. */
  async join(
    manager: EntityManager,
    clinicId: string,
    role: UserRole.PROFESSIONAL | UserRole.RECEPTIONIST,
    member: StaffMember,
    account: User | null,
  ): Promise<JoinedAccount> {
    // Held until the transaction ends: closing the clinic waits and then
    // releases this account too, or comes first and nobody is hired.
    const clinic = await manager.findOne(Clinic, {
      where: { id: clinicId, isActive: true },
      select: { id: true },
      lock: { mode: 'pessimistic_read' },
    });
    if (!clinic) throw new ConflictException('Esta clínica foi fechada');

    if (!account) return this.create(manager, clinicId, role, member);
    assertAccountLinkable(account, clinicId);

    if (account.clinicId && account.role !== UserRole.PATIENT) {
      // Already in the team: keeps the password. The owner stays the owner.
      if (account.role !== UserRole.CLINIC_OWNER && account.role !== role) {
        await manager.update(User, { id: account.id, clinicId }, { role });
      }
      return { user: account };
    }

    const { tempPassword, changes } = await newPassword();
    // Before the account's row, in the order reopening takes them (clinic, then user).
    await forgetClosedClinics(manager, account.id);
    const { affected } = await manager.update(
      User,
      // Still where it was read: another clinic may have hired meanwhile.
      { id: account.id, clinicId: account.clinicId ?? IsNull() },
      { ...changes, clinicId, role },
    );
    if (!affected) {
      throw new ConflictException(
        'Este e-mail já pertence a uma conta vinculada a outra clínica',
      );
    }
    return { user: account, tempPassword };
  }

  /** There is no "forgot my password": the owner hands out a new one. */
  async resetPassword(
    manager: EntityManager,
    where: {
      id: string;
      clinicId: string;
      role: UserRole.PROFESSIONAL | UserRole.RECEPTIONIST;
    },
  ): Promise<TempPasswordDto | null> {
    const account = await manager.findOne(User, {
      where,
      select: { id: true, email: true },
    });
    if (!account) return null;
    const { tempPassword, changes } = await newPassword();
    const { affected } = await manager.update(User, where, changes);
    return affected ? { email: account.email, tempPassword } : null;
  }

  /**
   * Cuts the access at once, open sessions included: the guards read role and
   * clinic from the database. The role goes back to the one of who just signed
   * up, so that no later link brings the old permissions back with it.
   */
  async leave(
    manager: EntityManager,
    where: {
      id: string;
      clinicId: string;
      role: UserRole.PROFESSIONAL | UserRole.RECEPTIONIST;
    },
  ): Promise<boolean> {
    const { affected } = await manager.update(User, where, {
      clinicId: null as unknown as string,
      role: UserRole.PATIENT,
    });
    return !!affected;
  }

  private async create(
    manager: EntityManager,
    clinicId: string,
    role: UserRole,
    { firstName, lastName, email }: StaffMember,
  ): Promise<JoinedAccount> {
    const { tempPassword, changes } = await newPassword();
    try {
      const user = await manager.save(
        manager.create(User, {
          ...changes,
          email: email.trim().toLowerCase(),
          firstName,
          lastName,
          role,
          clinicId,
        }),
      );
      return { user, tempPassword };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Este e-mail acabou de ser cadastrado. Confira a lista.',
        );
      }
      throw error;
    }
  }
}

async function newPassword() {
  const tempPassword = randomBytes(6).toString('hex');
  return {
    tempPassword,
    changes: {
      password: await bcrypt.hash(tempPassword, 10),
      passwordChangedAt: new Date(),
      mustChangePassword: true,
    },
  };
}
