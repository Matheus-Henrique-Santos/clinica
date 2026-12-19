import { MigrationInterface, QueryRunner } from 'typeorm';

const CREATED: string[] = [
  'ai_usage',
  'appointment_series',
  'clinical_access_logs',
  'clinical_addenda',
  'professional_time_off',
];
const CREATED_AND_UPDATED: string[] = [
  'appointment_types',
  'appointments',
  'clinic_holidays',
  'clinical_assessments',
  'clinics',
  'evolutions',
  'patients',
  'professionals',
  'users',
];

/** Columns the database itself fills, with `now()` in the time zone of the session. */
const FILLED_BY_DATABASE: Record<string, string[]> = {
  ...Object.fromEntries(CREATED.map((table) => [table, ['createdAt']])),
  ...Object.fromEntries(
    CREATED_AND_UPDATED.map((table) => [table, ['createdAt', 'updatedAt']]),
  ),
  patient_record_chunks: ['updatedAt'],
};

/**
 * `TIMESTAMP` keeps the clock reading and drops the zone: the database wrote
 * it in its own zone (UTC) and the API read it back in the zone of the
 * machine, so on a computer in Brazil the access log and the addenda came out
 * three hours ahead.
 *
 * Without `USING`, PostgreSQL reads the old values in the session zone, the
 * one `now()` had used, so each row keeps the instant it was written. Chat
 * messages are the exception: the API fills their date, in its own zone.
 *
 * `startTime` and the other columns written only by the API are untouched:
 * they are written and read in the same zone.
 */
export class AuditTimestampsWithTimeZone1797699600000 implements MigrationInterface {
  name = 'AuditTimestampsWithTimeZone1797699600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.convert(queryRunner, 'TIMESTAMP WITH TIME ZONE');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await this.convert(queryRunner, 'TIMESTAMP');
  }

  private async convert(queryRunner: QueryRunner, type: string) {
    for (const [table, columns] of Object.entries(FILLED_BY_DATABASE)) {
      const changes = columns.map(
        (name) => `ALTER COLUMN "${name}" TYPE ${type}`,
      );
      await queryRunner.query(`ALTER TABLE "${table}" ${changes.join(', ')}`);
    }
    const apiZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    await queryRunner.query(
      `ALTER TABLE "patient_chat_messages" ALTER COLUMN "createdAt" TYPE ${type} USING "createdAt" AT TIME ZONE '${apiZone}'`,
    );
  }
}
