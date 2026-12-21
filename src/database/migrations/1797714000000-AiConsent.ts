import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Record text only goes to an AI provider with the clinic owner's consent,
 * and never for a patient who refused. Existing clinics start off: the
 * owner turns the assistant on in Configurações.
 */
export class AiConsent1797714000000 implements MigrationInterface {
  name = 'AiConsent1797714000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "clinics"
        ADD "aiEnabled" boolean NOT NULL DEFAULT false,
        ADD "aiEnabledAt" TIMESTAMP WITH TIME ZONE,
        ADD "aiEnabledBy" uuid
    `);
    await queryRunner.query(
      `ALTER TABLE "patients" ADD "aiOptOut" boolean NOT NULL DEFAULT false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "patients" DROP COLUMN "aiOptOut"`);
    await queryRunner.query(`
      ALTER TABLE "clinics"
        DROP COLUMN "aiEnabledBy",
        DROP COLUMN "aiEnabledAt",
        DROP COLUMN "aiEnabled"
    `);
  }
}
