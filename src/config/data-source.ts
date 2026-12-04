import { DataSource } from 'typeorm';
import { databaseConfig } from './database.config';

/** Data source used by the TypeORM CLI (migrations) and the seed script. */
export const AppDataSource = new DataSource(databaseConfig());
