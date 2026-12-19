import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The reminder sweep records which start time the patient was told about. Replaces two columns
 * nothing ever wrote to.
 */
export class AppointmentRemindedStartTime1797695000000 implements MigrationInterface {
  name = 'AppointmentRemindedStartTime1797695000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP COLUMN "emailReminderSent"`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP COLUMN "emailReminderSentAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ADD "remindedStartTime" TIMESTAMP`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP COLUMN "remindedStartTime"`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ADD "emailReminderSentAt" TIMESTAMP`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ADD "emailReminderSent" boolean NOT NULL DEFAULT false`,
    );
  }
}
