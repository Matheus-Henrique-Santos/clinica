import { MigrationInterface, QueryRunner } from 'typeorm';

export class PatientChat1796430070552 implements MigrationInterface {
  name = 'PatientChat1796430070552';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // pgvector (the docker-compose and CI images ship it). Excerpts are
    // always filtered by patient first, so no ANN index is needed.
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS vector`);
    await queryRunner.query(
      `CREATE TYPE "public"."patient_record_chunks_sourcetype_enum" AS ENUM('evolution', 'assessment', 'addendum', 'schedule')`,
    );
    await queryRunner.query(
      `CREATE TABLE "patient_record_chunks" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "patientId" character varying NOT NULL, "sourceType" "public"."patient_record_chunks_sourcetype_enum" NOT NULL, "sourceId" uuid NOT NULL, "sourceDate" date NOT NULL, "content" text NOT NULL, "contentHash" character varying(64) NOT NULL, "embedder" character varying(80) NOT NULL, "embedding" vector(256) NOT NULL, "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_afaea6fcfff0a7f5f0664d5a89a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_a12ddb0ef9289750aeea7f7e83" ON "patient_record_chunks" ("sourceType", "sourceId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_5018d5cc7b9ae074b8d0a579f3" ON "patient_record_chunks" ("clinicId", "patientId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "patient_chat_messages" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clinicId" character varying NOT NULL, "patientId" character varying NOT NULL, "userId" character varying NOT NULL, "role" character varying(10) NOT NULL, "content" text NOT NULL, "citations" jsonb NOT NULL DEFAULT '[]', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_f15d4a6db4128a6bab278049e84" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_39a151876f29da6415984239e6" ON "patient_chat_messages" ("clinicId", "patientId", "userId", "createdAt") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_39a151876f29da6415984239e6"`,
    );
    await queryRunner.query(`DROP TABLE "patient_chat_messages"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_5018d5cc7b9ae074b8d0a579f3"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a12ddb0ef9289750aeea7f7e83"`,
    );
    await queryRunner.query(`DROP TABLE "patient_record_chunks"`);
    await queryRunner.query(
      `DROP TYPE "public"."patient_record_chunks_sourcetype_enum"`,
    );
  }
}
