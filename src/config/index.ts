import * as dotenv from 'dotenv';
import {
  AiProviderName,
  EmbeddingsProviderName,
  Environment,
  EvidenceSourceName,
  SchedulingDriverName,
  NotifyDriverName,
  PdfDriverName,
  validateEnvironment,
} from './env.validation';

export interface AppConfig {
  env: Environment;
  port: number;
  apiUrl: string;
  corsOrigins: string[] | true;
  apiDocs: boolean;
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
  auth: { loginRateLimit: number };
  redis: { host: string; port: number; password?: string };
  mail: {
    host?: string;
    port: number;
    secure: boolean;
    user?: string;
    password?: string;
    from: string;
  };
  ai: {
    provider: AiProviderName;
    apiKey?: string;
    model?: string;
    baseUrl?: string;
    timeoutMs: number;
    maxRetries: number;
    totalTimeoutMs: number;
    chatContextChars: number;
    dailyRequestsPerClinic: number;
    /** 0 = no cap. */
    dailyCostMicrosPerClinic: number;
    pricePerMTok: { input: number; output: number };
  };
  embeddings: {
    provider: EmbeddingsProviderName;
    pricePerMTok: number;
    model?: string;
    apiKey?: string;
    baseUrl?: string;
  };
  scheduling: {
    driver: SchedulingDriverName;
    agendaApiUrl?: string;
    agendaApiKey?: string;
    webhookSecret?: string;
    timeoutMs: number;
    sweepIntervalMs: number;
    orphanSweepIntervalMs: number;
  };
  notifications: {
    driver: NotifyDriverName;
    notificaApiUrl?: string;
    notificaApiKey?: string;
    timeoutMs: number;
    reminderSweepIntervalMs: number;
  };
  pdf: {
    driver: PdfDriverName;
    docForgeUrl?: string;
    docForgeKey?: string;
    timeoutMs: number;
  };
  evidence: {
    source: EvidenceSourceName;
    pubmedApiKey?: string;
    pubmedEmail?: string;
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
    apiDocs: env.API_DOCS_ENABLED ?? env.NODE_ENV !== Environment.Production,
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
    auth: { loginRateLimit: env.LOGIN_RATE_LIMIT },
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
    ai: {
      provider:
        env.AI_PROVIDER ??
        (env.NODE_ENV === Environment.Production
          ? AiProviderName.Disabled
          : AiProviderName.Fake),
      apiKey: env.AI_API_KEY,
      model: env.AI_MODEL,
      baseUrl: env.AI_BASE_URL,
      timeoutMs: env.AI_TIMEOUT_MS,
      maxRetries: env.AI_MAX_RETRIES,
      totalTimeoutMs: env.AI_TOTAL_TIMEOUT_MS,
      chatContextChars: env.AI_CHAT_CONTEXT_CHARS,
      dailyRequestsPerClinic: env.AI_DAILY_REQUESTS_PER_CLINIC,
      dailyCostMicrosPerClinic: Math.round(
        env.AI_DAILY_COST_USD_PER_CLINIC * 1_000_000,
      ),
      pricePerMTok: {
        input: env.AI_PRICE_INPUT_PER_MTOK,
        output: env.AI_PRICE_OUTPUT_PER_MTOK,
      },
    },
    embeddings: {
      provider: env.EMBEDDINGS_PROVIDER,
      pricePerMTok: env.EMBEDDINGS_PRICE_PER_MTOK,
      model: env.EMBEDDINGS_MODEL,
      apiKey: env.EMBEDDINGS_API_KEY,
      baseUrl: env.EMBEDDINGS_BASE_URL,
    },
    evidence: {
      source:
        env.EVIDENCE_SOURCE ??
        (env.NODE_ENV === Environment.Test
          ? EvidenceSourceName.Fake
          : EvidenceSourceName.PubMed),
      pubmedApiKey: env.PUBMED_API_KEY,
      pubmedEmail: env.PUBMED_EMAIL,
    },
    scheduling: {
      driver: env.SCHEDULING_DRIVER,
      agendaApiUrl: env.AGENDA_API_URL,
      agendaApiKey: env.AGENDA_API_KEY,
      webhookSecret: env.AGENDA_WEBHOOK_SECRET,
      timeoutMs: env.AGENDA_API_TIMEOUT_MS,
      sweepIntervalMs: env.AGENDA_SWEEP_INTERVAL_MS,
      orphanSweepIntervalMs: env.AGENDA_ORPHAN_SWEEP_INTERVAL_MS,
    },
    notifications: {
      driver: env.NOTIFY_DRIVER,
      notificaApiUrl: env.NOTIFICA_API_URL,
      notificaApiKey: env.NOTIFICA_API_KEY,
      timeoutMs: env.NOTIFICA_API_TIMEOUT_MS,
      reminderSweepIntervalMs: env.REMINDER_SWEEP_INTERVAL_MS,
    },
    pdf: {
      driver: env.PDF_DRIVER,
      docForgeUrl: env.DOC_FORGE_URL,
      docForgeKey: env.DOC_FORGE_KEY,
      timeoutMs: env.DOC_FORGE_TIMEOUT_MS,
    },
  };

  return cached;
}

/** Drops the memoized configuration (tests that tweak `process.env`). */
export function resetAppConfig(): void {
  cached = undefined;
}
