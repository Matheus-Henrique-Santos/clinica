import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { User, UserRole } from '../../modules/auth/entities/user.entity';

export const DEV_USERNAME = 'Matheus';
export const DEV_PASSWORD = '123';
const DEV_EMAIL = 'matheus@controlador-agendas.local';

/**
 * The local development login (Matheus / 123) exists only on a developer's
 * machine: with NODE_ENV=development (the default when unset) or with
 * DEV_SEED_USER=true outside production. Production never gets it, flag or
 * not.
 */
export function shouldSeedDevUser(env: NodeJS.ProcessEnv): boolean {
  const nodeEnv = env.NODE_ENV ?? 'development';
  if (nodeEnv === 'production') return false;
  return nodeEnv === 'development' || env.DEV_SEED_USER === 'true';
}

export interface DevUserResult {
  created: boolean;
  userId: string;
}

/**
 * Creates the development user as a co-owner of `clinicId` (the demo clinic).
 * It is written straight to the table: the registration rules for passwords
 * apply to real sign-ups, not to this fixed local account. Idempotent: an
 * existing "matheus" (any case) is left as it is.
 */
export async function seedDevUser(
  dataSource: DataSource,
  clinicId: string,
): Promise<DevUserResult> {
  return dataSource.transaction(async (manager) => {
    const existing = await manager
      .getRepository(User)
      .createQueryBuilder('user')
      .where('lower(user.username) = lower(:username)', {
        username: DEV_USERNAME,
      })
      .getOne();
    if (existing) return { created: false, userId: existing.id };

    const user = await manager.save(
      User,
      manager.create(User, {
        username: DEV_USERNAME,
        email: DEV_EMAIL,
        password: await bcrypt.hash(DEV_PASSWORD, 10),
        firstName: 'Matheus',
        lastName: 'Henrique',
        role: UserRole.CLINIC_OWNER,
        clinicId,
      }),
    );
    return { created: true, userId: user.id };
  });
}
