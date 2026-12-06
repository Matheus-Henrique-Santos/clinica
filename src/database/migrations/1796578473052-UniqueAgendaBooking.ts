import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * One appointment per booking of the shared agenda service: a webhook or a
 * release sweep that looks an appointment up by its booking id finds exactly
 * one. Appointments without a booking (local driver) stay unrestricted.
 */
export class UniqueAgendaBooking1796578473052 implements MigrationInterface {
  name = 'UniqueAgendaBooking1796578473052';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_3ad7aba42a65838c3df5020439"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_b7ab9ba23368de415c4467fd57" ON "appointments" ("agendaBookingId") WHERE "agendaBookingId" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_b7ab9ba23368de415c4467fd57"`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_3ad7aba42a65838c3df5020439" ON "appointments" ("agendaBookingId") `,
    );
  }
}
