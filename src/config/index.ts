import * as dotenv from 'dotenv';
import { Environment, validateEnvironment } from './env.validation';

export interface AppConfig {
  env: Environment;
  port: number;
  apiUrl: string;
  corsOrigins: string[] | true;
  database: {
    host: string;
    port: number;
    username: string;
    password: string;
    name: string;
    ssl: boolean;
    migrationsRun: boolean;
  };
  jwt: { secret: string; expiresIn: number };
  redis: { host: string; port: number; password?: string };
  mail: {
    host?: string;
    port: number;
    secure: boolean;
    user?: string;
    password?: string;
    from: string;
  };
}

let cached: AppConfig | undefined;

/**
 * Typed configuration built from the validated environment. Loaded lazily so
 * importing a module never requires a complete `.env` (unit tests), while the
 * first real use — app bootstrap or the migrations CLI — fails fast.
 */
export function appConfig(): AppConfig {
  if (cached) return cached;

  dotenv.config({ quiet: true });
  const env = validateEnvironment(process.env);

  cached = {
    env: env.NODE_ENV,
    port: env.PORT,
    apiUrl: env.API_URL,
    corsOrigins: env.CORS_ORIGINS
      ? env.CORS_ORIGINS.split(',').map((origin) => origin.trim())
      : true,
    database: {
      host: env.DATABASE_HOST,
      port: env.DATABASE_PORT,
      username: env.DATABASE_USERNAME,
      password: env.DATABASE_PASSWORD,
      name: env.DATABASE_NAME,
      ssl: env.DATABASE_SSL,
      migrationsRun: env.DATABASE_MIGRATIONS_RUN,
    },
    jwt: { secret: env.JWT_SECRET, expiresIn: env.JWT_EXPIRATION },
    redis: {
      host: env.REDIS_HOST,
      port: env.REDIS_PORT,
      password: env.REDIS_PASSWORD,
    },
    mail: {
      host: env.MAIL_HOST,
      port: env.MAIL_PORT,
      secure: env.MAIL_SECURE,
      user: env.MAIL_USER,
      password: env.MAIL_PASSWORD,
      from: env.MAIL_FROM,
    },
  };

  return cached;
}

/** Drops the memoized configuration (tests that tweak `process.env`). */
export function resetAppConfig(): void {
  cached = undefined;
}
