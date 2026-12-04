import { MigrationInterface, QueryRunner } from 'typeorm';

export class AppointmentSeries1796426755849 implements MigrationInterface {
  name = 'AppointmentSeries1796426755849';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "appointment_series" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "professionalId" character varying NOT NULL, "patientId" character varying, "appointmentTypeId" uuid, "weekdays" smallint array NOT NULL, "startTime" character varying(5) NOT NULL, "durationMinutes" integer NOT NULL, "sessions" integer NOT NULL, "startDate" date NOT NULL, "notes" character varying, "createdBy" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "CHK_appointment_series_weekdays" CHECK (cardinality("weekdays") BETWEEN 1 AND 7 AND "weekdays" <@ ARRAY[0,1,2,3,4,5,6]::smallint[]), CONSTRAINT "CHK_appointment_series_duration" CHECK ("durationMinutes" BETWEEN 5 AND 480), CONSTRAINT "CHK_appointment_series_sessions" CHECK ("sessions" BETWEEN 1 AND 60), CONSTRAINT "PK_bd888c4bf857fc6a5ffbdf25c22" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_217356518bb363390ee5f5f285" ON "appointment_series" ("clinicId", "patientId") `,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP COLUMN "isRecurring"`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP COLUMN "recurringPattern"`,
    );
    await queryRunner.query(`ALTER TABLE "appointments" ADD "seriesId" uuid`);
    await queryRunner.query(
      `CREATE INDEX "IDX_09499186990c554a9bf04ac8e3" ON "appointments" ("seriesId") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_09499186990c554a9bf04ac8e3"`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP COLUMN "seriesId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ADD "recurringPattern" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ADD "isRecurring" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_217356518bb363390ee5f5f285"`,
    );
    await queryRunner.query(`DROP TABLE "appointment_series"`);
  }
}
