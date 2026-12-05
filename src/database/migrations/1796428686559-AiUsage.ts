import { MigrationInterface, QueryRunner } from 'typeorm';

export class AiUsage1796428686559 implements MigrationInterface {
  name = 'AiUsage1796428686559';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "ai_usage" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "userId" character varying NOT NULL, "feature" character varying(40) NOT NULL, "provider" character varying(20) NOT NULL, "model" character varying(80), "inputTokens" integer NOT NULL DEFAULT '0', "outputTokens" integer NOT NULL DEFAULT '0', "costMicros" bigint NOT NULL DEFAULT '0', "latencyMs" integer NOT NULL, "success" boolean NOT NULL, "error" character varying(120), "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_3dddab3a15520a9c3eba859195d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_1cc57cd6a388d862067d9ef3eb" ON "ai_usage" ("clinicId", "createdAt") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_1cc57cd6a388d862067d9ef3eb"`,
    );
    await queryRunner.query(`DROP TABLE "ai_usage"`);
  }
}
