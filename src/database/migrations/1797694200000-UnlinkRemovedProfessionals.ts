import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Removing a professional used to leave the login in the clinic, still able to open patients and
 * records. New removals unlink it; this does the same for those already removed. The down does
 * nothing: giving the access back has to be somebody's decision.
 */
export class UnlinkRemovedProfessionals1797694200000 implements MigrationInterface {
  name = 'UnlinkRemovedProfessionals1797694200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "users" u SET "clinicId" = NULL
      WHERE u."role" = 'professional'
        AND EXISTS (
          SELECT 1 FROM "professionals" p
          WHERE p."userId" = u."id"::text AND p."clinicId" = u."clinicId" AND NOT p."isActive"
        )
        AND NOT EXISTS (
          SELECT 1 FROM "professionals" p
          WHERE p."userId" = u."id"::text AND p."clinicId" = u."clinicId" AND p."isActive"
        )
    `);
  }

  public async down(): Promise<void> {}
}
