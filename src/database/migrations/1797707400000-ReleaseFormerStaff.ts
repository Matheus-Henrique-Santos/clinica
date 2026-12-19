import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Who had been removed and was then registered as a patient, in the same clinic
 * or in another, went in with the role of a professional. Every real one has an
 * active profile in the clinic of the account; whoever does not is released.
 * Down does nothing: nobody gets access back.
 */
export class ReleaseFormerStaff1797707400000 implements MigrationInterface {
  name = 'ReleaseFormerStaff1797707400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "users" u SET "clinicId" = NULL, "role" = 'patient'
      WHERE u."role" = 'professional'
        AND NOT EXISTS (
          SELECT 1 FROM "professionals" p
          WHERE p."userId" = u."id"::text AND p."clinicId" = u."clinicId" AND p."isActive"
        )
    `);
  }

  public async down(): Promise<void> {}
}
