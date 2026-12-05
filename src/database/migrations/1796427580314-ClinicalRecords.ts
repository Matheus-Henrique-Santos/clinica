import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Signed records are frozen at the database too, so not even a bug or a
 * manual UPDATE in production can rewrite a signed chart entry.
 */
const SIGNED_RECORD_GUARD = `
CREATE OR REPLACE FUNCTION clinical_record_signed_immutable() RETURNS trigger AS $$
BEGIN
  IF OLD."status" = 'signed' OR OLD."legacy" THEN
    RAISE EXCEPTION 'signed clinical record % in % is immutable', OLD."id", TG_TABLE_NAME
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql`;

const CHART_TABLES = [
  'evolutions',
  'patient_assessments',
  'clinical_addenda',
  'clinical_access_logs',
];

const APPEND_ONLY_GUARD = `
CREATE OR REPLACE FUNCTION clinical_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql`;

export class ClinicalRecords1796427580314 implements MigrationInterface {
  name = 'ClinicalRecords1796427580314';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."idx_clinic_appointment"`);
    await queryRunner.query(
      `CREATE TYPE "public"."patient_assessments_status_enum" AS ENUM('draft', 'signed')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."patient_assessments_kind_enum" AS ENUM('initial', 'reassessment')`,
    );
    await queryRunner.query(
      `CREATE TABLE "patient_assessments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "patientId" character varying NOT NULL, "professionalId" character varying NOT NULL, "authorUserId" uuid, "status" "public"."patient_assessments_status_enum" NOT NULL DEFAULT 'draft', "signedAt" TIMESTAMP WITH TIME ZONE, "signedByUserId" uuid, "contentHash" character varying(64), "legacy" boolean NOT NULL DEFAULT false, "painLevel" smallint, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "appointmentId" character varying, "kind" "public"."patient_assessments_kind_enum" NOT NULL, "assessmentDate" date NOT NULL, "chiefComplaint" text, "historyOfPresentIllness" text, "pastHistory" text, "medications" text, "physicalExam" text, "functionalDiagnosis" text, "goals" text, "treatmentPlan" text, CONSTRAINT "CHK_patient_assessments_signature" CHECK ("status" <> 'signed' OR ("signedAt" IS NOT NULL AND "signedByUserId" IS NOT NULL AND "contentHash" IS NOT NULL)), CONSTRAINT "CHK_patient_assessments_pain_level" CHECK ("painLevel" BETWEEN 0 AND 10), CONSTRAINT "PK_ebf98ca471a9d30bde49b4de677" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_4e597de6ca9b0f997ce290a2e2" ON "patient_assessments" ("clinicId", "patientId", "assessmentDate") `,
    );
    await queryRunner.query(
      `CREATE TABLE "clinical_addenda" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "evolutionId" uuid, "assessmentId" uuid, "authorUserId" uuid NOT NULL, "authorName" character varying(160) NOT NULL, "text" text NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_clinical_addenda_one_record" CHECK (num_nonnulls("evolutionId", "assessmentId") = 1), CONSTRAINT "PK_552161150b64336d00c3e0c097a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_46dba42a01dfa14ab95c5a2ab0" ON "clinical_addenda" ("assessmentId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_5f9dcf4f6b9a21dbaba01bddcb" ON "clinical_addenda" ("evolutionId") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."clinical_access_logs_recordtype_enum" AS ENUM('evolution', 'assessment', 'patient_record')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."clinical_access_logs_action_enum" AS ENUM('list', 'view', 'create', 'update', 'sign', 'addendum', 'discard')`,
    );
    await queryRunner.query(
      `CREATE TABLE "clinical_access_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "userId" uuid NOT NULL, "patientId" uuid, "recordType" "public"."clinical_access_logs_recordtype_enum" NOT NULL, "recordId" uuid, "action" "public"."clinical_access_logs_action_enum" NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_eb9e82438f17cdb18dce01327c6" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e048a717303f3ae0e5a10606d2" ON "clinical_access_logs" ("clinicId", "patientId", "createdAt") `,
    );
    // Keep what was written: the old free-text fields map onto SOAP.
    await queryRunner.query(
      `ALTER TABLE "evolutions" RENAME COLUMN "findings" TO "objective"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" RENAME COLUMN "diagnosis" TO "assessment"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" RENAME COLUMN "treatment" TO "plan"`,
    );
    // Attachment names survive in the notes before the column goes.
    await queryRunner.query(
      `UPDATE "evolutions" SET "notes" = concat_ws(E'\\n', "notes", 'Anexos: ' || "attachments") WHERE coalesce("attachments", '') <> ''`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" DROP COLUMN "attachments"`,
    );
    await queryRunner.query(`ALTER TABLE "evolutions" ADD "authorUserId" uuid`);
    await queryRunner.query(
      `CREATE TYPE "public"."evolutions_status_enum" AS ENUM('draft', 'signed')`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" ADD "status" "public"."evolutions_status_enum" NOT NULL DEFAULT 'draft'`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" ADD "signedAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" ADD "signedByUserId" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" ADD "contentHash" character varying(64)`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" ADD "painLevel" smallint`,
    );
    await queryRunner.query(`ALTER TABLE "evolutions" ADD "subjective" text`);
    // Legacy drafts belong to the professional of the appointment.
    await queryRunner.query(
      `UPDATE "evolutions" e SET "authorUserId" = p."userId"::uuid FROM "professionals" p WHERE p."id"::text = e."professionalId"`,
    );
    // Everything written before signatures existed becomes a read-only
    // legacy record that the whole care team still sees (duplicates
    // included); it is never presented as signed.
    await queryRunner.query(
      `ALTER TABLE "evolutions" ADD "legacy" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(`UPDATE "evolutions" SET "legacy" = true`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_evolutions_active_appointment" ON "evolutions" ("appointmentId") WHERE "isActive" AND NOT "legacy"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" ADD CONSTRAINT "CHK_evolutions_signature" CHECK ("status" <> 'signed' OR ("signedAt" IS NOT NULL AND "signedByUserId" IS NOT NULL AND "contentHash" IS NOT NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" ADD CONSTRAINT "CHK_evolutions_pain_level" CHECK ("painLevel" BETWEEN 0 AND 10)`,
    );
    await queryRunner.query(
      `ALTER TABLE "clinical_addenda" ADD CONSTRAINT "FK_5f9dcf4f6b9a21dbaba01bddcb3" FOREIGN KEY ("evolutionId") REFERENCES "evolutions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "clinical_addenda" ADD CONSTRAINT "FK_46dba42a01dfa14ab95c5a2ab0d" FOREIGN KEY ("assessmentId") REFERENCES "patient_assessments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(SIGNED_RECORD_GUARD);
    await queryRunner.query(APPEND_ONLY_GUARD);
    for (const table of ['evolutions', 'patient_assessments']) {
      await queryRunner.query(
        `CREATE TRIGGER "${table}_signed_immutable" BEFORE UPDATE OR DELETE ON "${table}" FOR EACH ROW EXECUTE FUNCTION clinical_record_signed_immutable()`,
      );
    }
    for (const table of ['clinical_addenda', 'clinical_access_logs']) {
      await queryRunner.query(
        `CREATE TRIGGER "${table}_append_only" BEFORE UPDATE OR DELETE ON "${table}" FOR EACH ROW EXECUTE FUNCTION clinical_append_only()`,
      );
    }
    // Row triggers do not fire on TRUNCATE.
    for (const table of CHART_TABLES) {
      await queryRunner.query(
        `CREATE TRIGGER "${table}_no_truncate" BEFORE TRUNCATE ON "${table}" FOR EACH STATEMENT EXECUTE FUNCTION clinical_append_only()`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of CHART_TABLES) {
      await queryRunner.query(
        `DROP TRIGGER "${table}_no_truncate" ON "${table}"`,
      );
    }
    for (const table of ['evolutions', 'patient_assessments']) {
      await queryRunner.query(
        `DROP TRIGGER "${table}_signed_immutable" ON "${table}"`,
      );
    }
    for (const table of ['clinical_addenda', 'clinical_access_logs']) {
      await queryRunner.query(
        `DROP TRIGGER "${table}_append_only" ON "${table}"`,
      );
    }
    await queryRunner.query(`DROP FUNCTION clinical_record_signed_immutable()`);
    await queryRunner.query(`DROP FUNCTION clinical_append_only()`);
    await queryRunner.query(
      `ALTER TABLE "clinical_addenda" DROP CONSTRAINT "FK_46dba42a01dfa14ab95c5a2ab0d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "clinical_addenda" DROP CONSTRAINT "FK_5f9dcf4f6b9a21dbaba01bddcb3"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" DROP CONSTRAINT "CHK_evolutions_pain_level"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" DROP CONSTRAINT "CHK_evolutions_signature"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_evolutions_active_appointment"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" DROP COLUMN "subjective"`,
    );
    await queryRunner.query(`ALTER TABLE "evolutions" DROP COLUMN "painLevel"`);
    await queryRunner.query(`ALTER TABLE "evolutions" DROP COLUMN "legacy"`);
    await queryRunner.query(
      `ALTER TABLE "evolutions" DROP COLUMN "contentHash"`,
    );
    await queryRunner.query(
      `ALTER TABLE "evolutions" DROP COLUMN "signedByUserId"`,
    );
    await queryRunner.query(`ALTER TABLE "evolutions" DROP COLUMN "signedAt"`);
    await queryRunner.query(`ALTER TABLE "evolutions" DROP COLUMN "status"`);
    await queryRunner.query(`DROP TYPE "public"."evolutions_status_enum"`);
    await queryRunner.query(
      `ALTER TABLE "evolutions" DROP COLUMN "authorUserId"`,
    );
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
      `DROP INDEX "public"."IDX_e048a717303f3ae0e5a10606d2"`,
    );
    await queryRunner.query(`DROP TABLE "clinical_access_logs"`);
    await queryRunner.query(
      `DROP TYPE "public"."clinical_access_logs_action_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."clinical_access_logs_recordtype_enum"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_5f9dcf4f6b9a21dbaba01bddcb"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_46dba42a01dfa14ab95c5a2ab0"`,
    );
    await queryRunner.query(`DROP TABLE "clinical_addenda"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_4e597de6ca9b0f997ce290a2e2"`,
    );
    await queryRunner.query(`DROP TABLE "patient_assessments"`);
    await queryRunner.query(
      `DROP TYPE "public"."patient_assessments_kind_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."patient_assessments_status_enum"`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_clinic_appointment" ON "evolutions" ("clinicId", "appointmentId") `,
    );
  }
}
