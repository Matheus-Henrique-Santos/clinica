/**
 * The e2e suite drops and recreates the schema, so it only ever runs against
 * a database whose name ends in `_test` (E2E_DATABASE_NAME, default
 * `controlador_agendas_test`), regardless of what `.env` points to.
 */
const database = process.env.E2E_DATABASE_NAME ?? 'controlador_agendas_test';

if (!database.endsWith('_test')) {
  throw new Error(
    `Refusing to run e2e tests against "${database}": name must end in _test`,
  );
}

process.env.NODE_ENV = 'test';
process.env.DATABASE_NAME = database;
process.env.DATABASE_MIGRATIONS_RUN = 'false';
process.env.JWT_SECRET ??= 'e2e-secret-not-for-production';
process.env.MAIL_HOST = '';
