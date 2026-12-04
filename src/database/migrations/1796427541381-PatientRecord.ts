import { MigrationInterface, QueryRunner } from 'typeorm';

export class PatientRecord1796427541381 implements MigrationInterface {
  name = 'PatientRecord1796427541381';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."clinical_assessments_kind_enum" AS ENUM('initial', 'reassessment')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."clinical_assessments_status_enum" AS ENUM('draft', 'signed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "clinical_assessments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "patientId" character varying NOT NULL, "professionalId" character varying NOT NULL, "kind" "public"."clinical_assessments_kind_enum" NOT NULL, "assessmentDate" date NOT NULL, "chiefComplaint" text, "historyOfPresentIllness" text, "pastHistory" text, "medications" text, "allergies" text, "physicalExam" text, "functionalTests" text, "physioDiagnosis" text, "goals" text, "status" "public"."clinical_assessments_status_enum" NOT NULL DEFAULT 'draft', "authorUserId" character varying NOT NULL, "signedAt" TIMESTAMP, "signedByUserId" character varying, "contentHash" character varying(64), "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_9df6dff17d134e510e11edec255" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_55442ac7b407eb0babe7b59ee1" ON "clinical_assessments" ("clinicId", "patientId") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."clinical_addenda_recordtype_enum" AS ENUM('evolution', 'assessment')`,
    );
    await queryRunner.query(
      `CREATE TABLE "clinical_addenda" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "patientId" character varying NOT NULL, "recordType" "public"."clinical_addenda_recordtype_enum" NOT NULL, "recordId" uuid NOT NULL, "text" text NOT NULL, "authorUserId" character varying NOT NULL, "authorProfessionalId" character varying NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_552161150b64336d00c3e0c097a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_fcb0b34e942343dd5c72f6ca0e" ON "clinical_addenda" ("recordType", "recordId") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."clinical_access_logs_action_enum" AS ENUM('view', 'create', 'update', 'sign', 'addendum', 'delete')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."clinical_access_logs_recordtype_enum" AS ENUM('evolution', 'assessment')`,
    );
    await queryRunner.query(
      `CREATE TABLE "clinical_access_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "patientId" character varying NOT NULL, "userId" character varying NOT NULL, "action" "public"."clinical_access_logs_action_enum" NOT NULL, "recordType" "public"."clinical_access_logs_recordtype_enum", "recordId" uuid, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_eb9e82438f17cdb18dce01327c6" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e048a717303f3ae0e5a10606d2" ON "clinical_access_logs" ("clinicId", "patientId", "createdAt") `,
    );
    // SOAP: existing notes keep their text under the new names.
    await queryRunner.query(
      `ALTER TABLE "evolutions" RENAME COLUMN "notes" TO "subjective"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" RENAME COLUMN "findings" TO "objective"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" RENAME COLUMN "diagnosis" TO "assessment"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" RENAME COLUMN "treatment" TO "plan"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" DROP COLUMN "attachments"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."evolutions_status_enum" AS ENUM('draft', 'signed')`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" ADD "status" "public"."evolutions_status_enum" NOT NULL DEFAULT 'draft'`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" ADD "authorUserId" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" ADD "signedAt" TIMESTAMP`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" ADD "signedByUserId" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" ADD "contentHash" character varying(64)`,
    );
    // Notes written before signing existed are closed as they are: signed,
    // with no signer or hash ("unverified"), so nobody can rewrite history.
    await queryRunner.query(
      `UPDATE "evolutions" SET "status" = 'signed', "signedAt" = "updatedAt"`,
    );
    // One evolution per appointment from now on; those legacy notes (no
    // author) are kept even when an appointment had more than one.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_evolution_active_appointment" ON "evolutions" ("appointmentId") WHERE "isActive" AND "authorUserId" IS NOT NULL`,
    );

    // Signed records and the audit tables are enforced by the database too,
    // so not even a script or a bug in the API can rewrite them.
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION zf_signed_record_is_immutable() RETURNS trigger AS $$
      BEGIN
        IF OLD."status" = 'signed' THEN
          RAISE EXCEPTION 'signed clinical record % is immutable', OLD."id"
            USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        RETURN NEW;
      END
      $$ LANGUAGE plpgsql`);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION zf_append_only() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION '% is append-only', TG_TABLE_NAME
          USING ERRCODE = 'integrity_constraint_violation';
      END
      $$ LANGUAGE plpgsql`);
    for (const table of ['evolutions', 'clinical_assessments']) {
      await queryRunner.query(
        `CREATE TRIGGER "${table}_signed_immutable" BEFORE UPDATE OR DELETE ON "${table}" FOR EACH ROW EXECUTE FUNCTION zf_signed_record_is_immutable()`,
      );
    }
    for (const table of ['clinical_addenda', 'clinical_access_logs']) {
      await queryRunner.query(
        `CREATE TRIGGER "${table}_append_only" BEFORE UPDATE OR DELETE ON "${table}" FOR EACH ROW EXECUTE FUNCTION zf_append_only()`,
      );
    }
    // Row triggers do not see TRUNCATE.
    for (const table of [
      'evolutions',
      'clinical_assessments',
      'clinical_addenda',
      'clinical_access_logs',
    ]) {
      await queryRunner.query(
        `CREATE TRIGGER "${table}_no_truncate" BEFORE TRUNCATE ON "${table}" FOR EACH STATEMENT EXECUTE FUNCTION zf_append_only()`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'evolutions',
      'clinical_assessments',
      'clinical_addenda',
      'clinical_access_logs',
    ]) {
      await queryRunner.query(
        `DROP TRIGGER "${table}_no_truncate" ON "${table}"`,
      );
    }
    for (const table of ['clinical_addenda', 'clinical_access_logs']) {
      await queryRunner.query(
        `DROP TRIGGER "${table}_append_only" ON "${table}"`,
      );
    }
    for (const table of ['evolutions', 'clinical_assessments']) {
      await queryRunner.query(
        `DROP TRIGGER "${table}_signed_immutable" ON "${table}"`,
      );
    }
    await queryRunner.query(`DROP FUNCTION IF EXISTS zf_append_only()`);
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS zf_signed_record_is_immutable()`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."uq_evolution_active_appointment"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" DROP COLUMN "contentHash"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" DROP COLUMN "signedByUserId"`,
    );
    await queryRunner.query(`ALTER TABLE "evolutions" DROP COLUMN "signedAt"`);
    await queryRunner.query(
      `ALTER TABLE "evolutions" DROP COLUMN "authorUserId"`,
    );
    await queryRunner.query(`ALTER TABLE "evolutions" DROP COLUMN "status"`);
    await queryRunner.query(`DROP TYPE "public"."evolutions_status_enum"`);
    await queryRunner.query(`ALTER TABLE "evolutions" ADD "attachments" text`);
    await queryRunner.query(
      `ALTER TABLE "evolutions" RENAME COLUMN "plan" TO "treatment"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" RENAME COLUMN "assessment" TO "diagnosis"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" RENAME COLUMN "objective" TO "findings"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" RENAME COLUMN "subjective" TO "notes"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_e048a717303f3ae0e5a10606d2"`,
    );
    await queryRunner.query(`DROP TABLE "clinical_access_logs"`);
    await queryRunner.query(
      `DROP TYPE "public"."clinical_access_logs_recordtype_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."clinical_access_logs_action_enum"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_fcb0b34e942343dd5c72f6ca0e"`,
    );
    await queryRunner.query(`DROP TABLE "clinical_addenda"`);
    await queryRunner.query(
      `DROP TYPE "public"."clinical_addenda_recordtype_enum"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_55442ac7b407eb0babe7b59ee1"`,
    );
    await queryRunner.query(`DROP TABLE "clinical_assessments"`);
    await queryRunner.query(
      `DROP TYPE "public"."clinical_assessments_status_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."clinical_assessments_kind_enum"`,
    );
  }
}
