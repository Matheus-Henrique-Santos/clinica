import { MigrationInterface, QueryRunner } from 'typeorm';

export class ClinicHolidays1796398554188 implements MigrationInterface {
  name = 'ClinicHolidays1796398554188';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."clinic_holidays_type_enum" AS ENUM('state', 'municipal', 'closure')`,
    );
    await queryRunner.query(
      `CREATE TABLE "clinic_holidays" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "name" character varying(120) NOT NULL, "type" "public"."clinic_holidays_type_enum" NOT NULL, "startDate" date NOT NULL, "endDate" date NOT NULL, "recurringYearly" boolean NOT NULL DEFAULT false, "createdByUserId" character varying NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "CHK_clinic_holidays_recurring_single_day" CHECK (NOT "recurringYearly" OR "endDate" = "startDate"), CONSTRAINT "CHK_clinic_holidays_range" CHECK ("endDate" >= "startDate"), CONSTRAINT "PK_1d01dd564a41bae9b0e0debef83" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_7ca4d3423e7b7ef27175d8112a" ON "clinic_holidays" ("clinicId", "startDate") `,
    );
    await queryRunner.query(
      `ALTER TABLE "clinics" ADD "observesOptionalHolidays" boolean NOT NULL DEFAULT true`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "clinics" DROP COLUMN "observesOptionalHolidays"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_7ca4d3423e7b7ef27175d8112a"`,
    );
    await queryRunner.query(`DROP TABLE "clinic_holidays"`);
    await queryRunner.query(`DROP TYPE "public"."clinic_holidays_type_enum"`);
  }
}
