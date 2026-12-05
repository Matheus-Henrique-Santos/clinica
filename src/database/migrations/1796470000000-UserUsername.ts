import { MigrationInterface, QueryRunner } from 'typeorm';

export class UserUsername1796470000000 implements MigrationInterface {
  name = 'UserUsername1796470000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "username" character varying(50)`,
    );
    // Unique without regard to case: "Matheus" and "matheus" are one login.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_users_username_lower" ON "users" (lower("username"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_users_username_lower"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "username"`);
  }
}
