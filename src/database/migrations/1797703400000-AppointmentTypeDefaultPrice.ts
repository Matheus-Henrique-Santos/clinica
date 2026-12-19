import { MigrationInterface, QueryRunner } from 'typeorm';

export class AppointmentTypeDefaultPrice1797703400000 implements MigrationInterface {
  name = 'AppointmentTypeDefaultPrice1797703400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "appointment_types" ADD "defaultPrice" numeric(10,2)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "appointment_types" DROP COLUMN "defaultPrice"`,
    );
  }
}
