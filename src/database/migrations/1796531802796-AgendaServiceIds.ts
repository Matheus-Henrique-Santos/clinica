import { MigrationInterface, QueryRunner } from 'typeorm';

/** Ids of the professional and the appointment in the shared agenda service. */
export class AgendaServiceIds1796531802796 implements MigrationInterface {
  name = 'AgendaServiceIds1796531802796';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "professionals" ADD "agendaResourceId" character varying(100)`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ADD "agendaBookingId" character varying(100)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_3ad7aba42a65838c3df5020439" ON "appointments" ("agendaBookingId") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_3ad7aba42a65838c3df5020439"`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP COLUMN "agendaBookingId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "professionals" DROP COLUMN "agendaResourceId"`,
    );
  }
}
