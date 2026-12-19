import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Who had been removed and was then registered as a patient went back into the
 * clinic with the role of a professional. The previous migration only looked
 * at accounts out of any clinic. Down does nothing: nobody gets access back.
 */
export class ReleaseFormerStaff1797707400000 implements MigrationInterface {
  name = 'ReleaseFormerStaff1797707400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "users" u SET "clinicId" = NULL, "role" = 'patient'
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
