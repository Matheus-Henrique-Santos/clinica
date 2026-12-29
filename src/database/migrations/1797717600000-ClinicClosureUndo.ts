import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A closed clinic can be reopened by its owner for 30 days. Closing takes the
 * access from the whole team, so who was in it (and as what) is kept aside to
 * give it back; when and by whom it closed tells the team why they are out.
 * The clinics closed before this have no list and cannot be reopened.
 */
export class ClinicClosureUndo1797717600000 implements MigrationInterface {
  name = 'ClinicClosureUndo1797717600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "clinics"
        ADD "closedAt" TIMESTAMP WITH TIME ZONE,
        ADD "closedBy" uuid
    `);
    await queryRunner.query(
      `CREATE TABLE "clinic_closure_members" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" uuid NOT NULL, "userId" uuid NOT NULL, "role" "public"."users_role_enum" NOT NULL, "professionalId" uuid, CONSTRAINT "PK_clinic_closure_members" PRIMARY KEY ("id"), CONSTRAINT "UQ_clinic_closure_members_member" UNIQUE ("clinicId", "userId"), CONSTRAINT "FK_clinic_closure_members_clinic" FOREIGN KEY ("clinicId") REFERENCES "clinics"("id") ON DELETE CASCADE)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_clinic_closure_members_user" ON "clinic_closure_members" ("userId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "clinic_closure_members"`);
    await queryRunner.query(`
      ALTER TABLE "clinics"
        DROP COLUMN "closedBy",
        DROP COLUMN "closedAt"
    `);
  }
}
