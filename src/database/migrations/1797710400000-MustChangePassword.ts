import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Everyone in the staff signs in with a password the owner handed out, because
 * until now nobody could change it: each one creates their own on the next
 * access. Whoever signed up alone (owners included) chose theirs.
 */
export class MustChangePassword1797710400000 implements MigrationInterface {
  name = 'MustChangePassword1797710400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "mustChangePassword" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `UPDATE "users" SET "mustChangePassword" = true WHERE "role" IN ('professional', 'receptionist')`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "mustChangePassword"`,
    );
  }
}
