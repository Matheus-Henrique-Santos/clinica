import { join } from 'node:path';
import type { DataSourceOptions } from 'typeorm';
import { entities } from '../database/entities';
import { appConfig } from './index';
import { Environment } from './env.validation';

/**
 * Schema changes go exclusively through versioned migrations: `synchronize`
 * is off in every environment, so the database never drifts silently from
 * what `src/database/migrations` describes.
 */
export const databaseConfig = (): DataSourceOptions => {
  const { database, env } = appConfig();

  return {
    type: 'postgres',
    host: database.host,
    port: database.port,
    username: database.username,
    password: database.password,
    database: database.name,
    entities,
    migrations: [join(__dirname, '..', 'database', 'migrations', '*.{ts,js}')],
    migrationsTableName: 'migrations',
    migrationsRun: database.migrationsRun,
    synchronize: false,
    logging:
      env === Environment.Development
        ? ['error', 'warn', 'migration']
        : ['error'],
    ssl: database.ssl ? { rejectUnauthorized: false } : false,
  };
};
