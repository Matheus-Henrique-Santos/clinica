import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1786992228136 implements MigrationInterface {
  name = 'InitialSchema1786992228136';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    await queryRunner.query(
      `CREATE TABLE "professionals" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" character varying NOT NULL, "clinicId" character varying NOT NULL, "firstName" character varying NOT NULL, "lastName" character varying NOT NULL, "email" character varying, "specialty" character varying NOT NULL, "licenseNumber" character varying, "phone" character varying, "crp" character varying, "workDays" text, "workStartTime" character varying, "workEndTime" character varying, "workSchedule" text, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_d7dc8473b49fcd938def2799387" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "patients" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" character varying, "clinicId" character varying NOT NULL, "firstName" character varying NOT NULL, "lastName" character varying, "cpf" character varying, "rg" character varying, "dateOfBirth" date, "diagnosis" text, "phone" character varying, "email" character varying, "address" character varying, "city" character varying, "state" character varying, "zipCode" character varying, "healthInsurance" character varying, "healthInsuranceNumber" character varying, "emergencyContact" character varying, "emergencyPhone" character varying, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_a7f0b9fcbb3469d5ec0b0aceaa7" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "evolutions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "appointmentId" character varying NOT NULL, "patientId" character varying NOT NULL, "professionalId" character varying NOT NULL, "evolutionDate" date NOT NULL, "findings" text, "diagnosis" text, "treatment" text, "notes" text, "attachments" text, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_ccd41fd21ebf67e8a8826636823" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_clinic_date" ON "evolutions" ("clinicId", "evolutionDate") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_clinic_appointment" ON "evolutions" ("clinicId", "appointmentId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_clinic_patient" ON "evolutions" ("clinicId", "patientId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "clinics" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "description" character varying, "ownerUserId" character varying NOT NULL, "isPremium" boolean NOT NULL DEFAULT false, "planId" character varying, "numberOfRooms" integer NOT NULL DEFAULT '1', "numberOfProfessionals" integer NOT NULL DEFAULT '5', "numberOfPatients" integer NOT NULL DEFAULT '50', "phone" character varying, "email" character varying, "address" character varying, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_5513b659e4d12b01a8ab3956abc" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."users_role_enum" AS ENUM('admin', 'clinic_owner', 'professional', 'receptionist', 'patient')`,
    );
    await queryRunner.query(
      `CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "email" character varying NOT NULL, "password" character varying NOT NULL, "firstName" character varying NOT NULL, "lastName" character varying NOT NULL, "role" "public"."users_role_enum" NOT NULL DEFAULT 'patient', "clinicId" character varying, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."appointments_status_enum" AS ENUM('pending', 'confirmed', 'completed', 'cancelled', 'no_show', 'no_show_without_warning', 'rescheduled')`,
    );
    await queryRunner.query(
      `CREATE TABLE "appointments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "patientId" character varying, "professionalId" character varying NOT NULL, "roomId" character varying, "startTime" TIMESTAMP NOT NULL, "endTime" TIMESTAMP NOT NULL, "status" "public"."appointments_status_enum" NOT NULL DEFAULT 'pending', "notes" character varying, "diagnosis" character varying, "treatment" character varying, "value" numeric(10,2), "healthInsuranceCode" character varying, "isRecurring" boolean NOT NULL DEFAULT false, "recurringPattern" character varying, "emailReminderSent" boolean NOT NULL DEFAULT false, "emailReminderSentAt" TIMESTAMP, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_4a437a9a27e948726b8bb3e36ad" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_dcb1853af33a87a5bc0dfda0fa" ON "appointments" ("clinicId", "startTime") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_12f0972572e62eaeb3e3b5a9c5" ON "appointments" ("clinicId", "patientId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_99e3d8792af5f54edc35338937" ON "appointments" ("clinicId", "professionalId", "startTime") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_99e3d8792af5f54edc35338937"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_12f0972572e62eaeb3e3b5a9c5"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_dcb1853af33a87a5bc0dfda0fa"`,
    );
    await queryRunner.query(`DROP TABLE "appointments"`);
    await queryRunner.query(`DROP TYPE "public"."appointments_status_enum"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "public"."users_role_enum"`);
    await queryRunner.query(`DROP TABLE "clinics"`);
    await queryRunner.query(`DROP INDEX "public"."idx_clinic_patient"`);
    await queryRunner.query(`DROP INDEX "public"."idx_clinic_appointment"`);
    await queryRunner.query(`DROP INDEX "public"."idx_clinic_date"`);
    await queryRunner.query(`DROP TABLE "evolutions"`);
    await queryRunner.query(`DROP TABLE "patients"`);
    await queryRunner.query(`DROP TABLE "professionals"`);
  }
}
