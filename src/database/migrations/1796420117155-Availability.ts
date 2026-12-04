import { MigrationInterface, QueryRunner } from 'typeorm';

export class Availability1796420117155 implements MigrationInterface {
  name = 'Availability1796420117155';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "appointment_types" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "name" character varying(80) NOT NULL, "durationMinutes" integer NOT NULL, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "CHK_appointment_types_duration" CHECK ("durationMinutes" BETWEEN 5 AND 480 AND "durationMinutes" % 5 = 0), CONSTRAINT "PK_18229fb868163d74004f114aaa6" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_906747aab4fe650be30048d886" ON "appointment_types" ("clinicId", "name") `,
    );
    await queryRunner.query(
      `CREATE TABLE "professional_time_off" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "professionalId" character varying NOT NULL, "startsAt" TIMESTAMP NOT NULL, "endsAt" TIMESTAMP NOT NULL, "reason" character varying(120) NOT NULL, "createdByUserId" character varying NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "CHK_professional_time_off_range" CHECK ("endsAt" > "startsAt"), CONSTRAINT "PK_f313f7e5d9b0fbad8a1fa493c79" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_d33176df5bfcc18f7266b3ce9f" ON "professional_time_off" ("clinicId", "professionalId", "startsAt") `,
    );
    await queryRunner.query(
      `ALTER TABLE "clinics" ADD "timeZone" character varying(64) NOT NULL DEFAULT 'America/Sao_Paulo'`,
    );
    await queryRunner.query(
      `ALTER TABLE "professionals" ADD "maxConcurrentAppointments" integer NOT NULL DEFAULT '1'`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ADD "appointmentTypeId" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "professionals" ADD CONSTRAINT "CHK_professionals_max_concurrent" CHECK ("maxConcurrentAppointments" BETWEEN 1 AND 20)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "professionals" DROP CONSTRAINT "CHK_professionals_max_concurrent"`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP COLUMN "appointmentTypeId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "professionals" DROP COLUMN "maxConcurrentAppointments"`,
    );
    await queryRunner.query(`ALTER TABLE "clinics" DROP COLUMN "timeZone"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_d33176df5bfcc18f7266b3ce9f"`,
    );
    await queryRunner.query(`DROP TABLE "professional_time_off"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_906747aab4fe650be30048d886"`,
    );
    await queryRunner.query(`DROP TABLE "appointment_types"`);
  }
}
