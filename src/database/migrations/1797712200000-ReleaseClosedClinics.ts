import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Closing a clinic used to only hide it from its owner's list: the team kept
 * the access and the owner could not open another. Settles the ones already
 * closed. Down does nothing: nobody gets access back.
 */
export class ReleaseClosedClinics1797712200000 implements MigrationInterface {
  name = 'ReleaseClosedClinics1797712200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "professionals" p SET "isActive" = false
      FROM "clinics" c
      WHERE c."id"::text = p."clinicId" AND NOT c."isActive"
    `);
    await queryRunner.query(`
      UPDATE "users" u
      SET "clinicId" = NULL,
          "role" = CASE WHEN u."role" = 'admin' THEN u."role" ELSE 'patient' END
      FROM "clinics" c
      WHERE c."id"::text = u."clinicId" AND NOT c."isActive"
    `);
  }

  public async down(): Promise<void> {}
}
