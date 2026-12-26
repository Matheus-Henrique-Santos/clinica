import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Done and no-show can be undone for a short while after they are marked:
 * the session keeps when and by whom its outcome was set, and every status
 * status change is kept, with its author, in its own append-only table
 * (same trigger as the record's audit tables). Sessions finished before
 * this have no mark to undo.
 */
export class AppointmentOutcomeUndo1797715800000 implements MigrationInterface {
  name = 'AppointmentOutcomeUndo1797715800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "appointment_status_changes" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "appointmentId" uuid NOT NULL, "fromStatus" "public"."appointments_status_enum" NOT NULL, "toStatus" "public"."appointments_status_enum" NOT NULL, "undo" boolean NOT NULL DEFAULT false, "userId" uuid, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_b5c5f9ed529e37635cbb22c02f8" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_6e57e004fa28287f1bd849f002" ON "appointment_status_changes" ("clinicId", "appointmentId", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE TRIGGER "appointment_status_changes_append_only" BEFORE UPDATE OR DELETE ON "appointment_status_changes" FOR EACH ROW EXECUTE FUNCTION zf_append_only()`,
    );
    await queryRunner.query(
      `CREATE TRIGGER "appointment_status_changes_no_truncate" BEFORE TRUNCATE ON "appointment_status_changes" FOR EACH STATEMENT EXECUTE FUNCTION zf_append_only()`,
    );
    await queryRunner.query(`
      ALTER TABLE "appointments"
        ADD "outcomeAt" TIMESTAMP WITH TIME ZONE,
        ADD "outcomeBy" uuid
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "appointments"
        DROP COLUMN "outcomeBy",
        DROP COLUMN "outcomeAt"
    `);
    await queryRunner.query(
      `DROP TRIGGER "appointment_status_changes_no_truncate" ON "appointment_status_changes"`,
    );
    await queryRunner.query(
      `DROP TRIGGER "appointment_status_changes_append_only" ON "appointment_status_changes"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_6e57e004fa28287f1bd849f002"`,
    );
    await queryRunner.query(`DROP TABLE "appointment_status_changes"`);
  }
}
