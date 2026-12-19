import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * - `passwordChangedAt` ends the sessions opened with a previous password.
 * - Whoever left a clinic goes back to the role of who just signed up: with the
 *   old one, being registered there as a patient gave the access back.
 * - Receptionists hired as professionals kept a role that closes the records.
 * - Patient logins opened nothing and only tied the e-mail to one clinic.
 *
 * The down drops the column; nobody gets an access back by reverting.
 */
export class StaffAccountLifecycle1797705600000 implements MigrationInterface {
  name = 'StaffAccountLifecycle1797705600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "passwordChangedAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `UPDATE "users" SET "role" = 'patient' WHERE "clinicId" IS NULL AND "role" IN ('professional', 'receptionist')`,
    );
    await queryRunner.query(`
      UPDATE "users" u SET "role" = 'professional'
      WHERE u."role" = 'receptionist'
        AND EXISTS (
          SELECT 1 FROM "professionals" p
          WHERE p."userId" = u."id"::text AND p."clinicId" = u."clinicId" AND p."isActive"
        )
    `);
    await queryRunner.query(
      `UPDATE "users" SET "clinicId" = NULL WHERE "role" = 'patient' AND "clinicId" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "passwordChangedAt"`,
    );
  }
}
