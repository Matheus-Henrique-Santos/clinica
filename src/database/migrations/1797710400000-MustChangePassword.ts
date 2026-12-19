import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Until now nobody could change the password a clinic owner handed out, so
 * whoever has one creates their own on the next access:
 * - the staff;
 * - who left it, maybe to open a clinic, with the password the former owner
 *   knows. `passwordChangedAt` is only set, so far, by handing one out; who left
 *   before it existed is found by the inactive professional profile.
 * Anyone else signed up alone and chose theirs.
 */
export class MustChangePassword1797710400000 implements MigrationInterface {
  name = 'MustChangePassword1797710400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "mustChangePassword" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `UPDATE "users" u SET "mustChangePassword" = true
       WHERE u."role" IN ('professional', 'receptionist')
         OR u."passwordChangedAt" IS NOT NULL
         OR EXISTS (
           SELECT 1 FROM "professionals" p
           WHERE p."userId" = u."id"::text AND NOT p."isActive"
         )`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "mustChangePassword"`,
    );
  }
}
