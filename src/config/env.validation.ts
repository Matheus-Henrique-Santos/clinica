import { plainToInstance } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export enum Environment {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

/** Placeholder secrets that must never reach production. */
const KNOWN_PLACEHOLDER_SECRETS = new Set([
  'dev-secret-key-change-in-production',
  'your_super_secret_jwt_key_change_this_in_production',
]);

/** Where AI requests go; `fake` answers locally (dev/tests). */
export enum AiProviderName {
  Disabled = 'disabled',
  Fake = 'fake',
  Anthropic = 'anthropic',
  OpenAi = 'openai',
}

/** Literature search for the evidence panel. */
export enum EvidenceSourceName {
  Disabled = 'disabled',
  Fake = 'fake',
  PubMed = 'pubmed',
}

/** Embeddings for the patient chat; `local` never leaves the server. */
export enum EmbeddingsProviderName {
  Local = 'local',
  OpenAi = 'openai',
}

/** Who keeps the agenda: this API alone, or the shared agenda service. */
export enum SchedulingDriverName {
  Local = 'local',
  AgendaApi = 'agenda-api',
}

/** Who sends the patient e-mails: this API (SMTP) or the shared notifica-api service. */
export enum NotifyDriverName {
  Local = 'local',
  NotificaApi = 'notifica-api',
}

/** Who draws the receipts: this API (pdfkit) or the shared doc-forge service. */
export enum PdfDriverName {
  Local = 'local',
  DocForge = 'doc-forge',
}

export class EnvironmentVariables {
  @IsEnum(Environment)
  NODE_ENV: Environment = Environment.Development;

  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 8040;

  @IsString()
  DATABASE_HOST = 'localhost';

  @IsInt()
  @Min(1)
  @Max(65535)
  DATABASE_PORT = 5432;

  @IsString()
  DATABASE_USERNAME: string;

  @IsString()
  DATABASE_PASSWORD: string;

  @IsString()
  DATABASE_NAME: string;

  @IsBoolean()
  DATABASE_SSL = false;

  @IsBoolean()
  DATABASE_MIGRATIONS_RUN = false;

  @IsString()
  @MinLength(16)
  JWT_SECRET: string;

  @IsInt()
  @Min(60)
  JWT_EXPIRATION = 86400;

  /** Sign-in attempts per minute for the same address and account. */
  @IsInt()
  @Min(1)
  LOGIN_RATE_LIMIT = 10;

  @IsString()
  REDIS_HOST = 'localhost';

  @IsInt()
  @Min(1)
  @Max(65535)
  REDIS_PORT = 6379;

  @IsOptional()
  @IsString()
  REDIS_PASSWORD?: string;

  @IsOptional()
  @IsString()
  MAIL_HOST?: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  MAIL_PORT = 1025;

  @IsBoolean()
  MAIL_SECURE = false;

  @IsOptional()
  @IsString()
  MAIL_USER?: string;

  @IsOptional()
  @IsString()
  MAIL_PASSWORD?: string;

  @IsEmail()
  MAIL_FROM = 'noreply@controlador-agendas.local';

  @IsUrl({ require_tld: false })
  API_URL = 'http://localhost:8040';

  @IsOptional()
  @IsString()
  CORS_ORIGINS?: string;

  /** Swagger UI at /docs. Unset: on outside production, off in production. */
  @IsOptional()
  @IsBoolean()
  API_DOCS_ENABLED?: boolean;

  /** Unset: `fake` outside production, `disabled` in production. */
  @IsOptional()
  @IsEnum(AiProviderName)
  AI_PROVIDER?: AiProviderName;

  @IsOptional()
  @IsString()
  AI_API_KEY?: string;

  @IsOptional()
  @IsString()
  AI_MODEL?: string;

  /** Override for proxies or OpenAI-compatible providers. */
  @IsOptional()
  @IsUrl({ require_tld: false })
  AI_BASE_URL?: string;

  @IsInt()
  @Min(1000)
  @Max(120000)
  AI_TIMEOUT_MS = 20000;

  @IsInt()
  @Min(0)
  @Max(5)
  AI_MAX_RETRIES = 2;

  /**
   * Ceiling for one call to the provider with all its retries and waits
   * (a chat question makes one call for the answer and one or more for
   * the vectors).
   */
  @IsInt()
  @Min(1000)
  @Max(300000)
  AI_TOTAL_TIMEOUT_MS = 45000;

  /**
   * Characters of the record that go with one chat question; the most
   * relevant excerpts come first and the rest is left out (with a notice).
   */
  @IsInt()
  @Min(4000)
  @Max(400000)
  AI_CHAT_CONTEXT_CHARS = 24000;

  /** Requests per clinic per day (cost guard). */
  @IsInt()
  @Min(1)
  AI_DAILY_REQUESTS_PER_CLINIC = 200;

  /**
   * Estimated spend per clinic per day in USD, embeddings included
   * (0 = no cap). Needs the AI_PRICE_* values to mean anything.
   */
  @IsNumber()
  @Min(0)
  AI_DAILY_COST_USD_PER_CLINIC = 0;

  /** USD per million tokens, for the usage report (0 = unknown). */
  @IsNumber()
  @Min(0)
  AI_PRICE_INPUT_PER_MTOK = 0;

  @IsNumber()
  @Min(0)
  AI_PRICE_OUTPUT_PER_MTOK = 0;

  /** USD per million tokens sent to a remote embeddings model. */
  @IsNumber()
  @Min(0)
  EMBEDDINGS_PRICE_PER_MTOK = 0;

  /** Unset: `fake` in tests, `pubmed` elsewhere. */
  @IsOptional()
  @IsEnum(EvidenceSourceName)
  EVIDENCE_SOURCE?: EvidenceSourceName;

  /** Optional NCBI key (10 instead of 3 requests per second). */
  @IsOptional()
  @IsString()
  PUBMED_API_KEY?: string;

  /** Contact NCBI asks API users to send. */
  @IsOptional()
  @IsEmail()
  PUBMED_EMAIL?: string;

  @IsEnum(EmbeddingsProviderName)
  EMBEDDINGS_PROVIDER = EmbeddingsProviderName.Local;

  @IsOptional()
  @IsString()
  EMBEDDINGS_MODEL?: string;

  @IsOptional()
  @IsString()
  EMBEDDINGS_API_KEY?: string;

  @IsOptional()
  @IsUrl({ require_tld: false })
  EMBEDDINGS_BASE_URL?: string;

  /** `local` (default): the agenda lives only in this database. */
  @IsEnum(SchedulingDriverName)
  SCHEDULING_DRIVER = SchedulingDriverName.Local;

  @IsOptional()
  @IsUrl({ require_tld: false })
  AGENDA_API_URL?: string;

  @IsOptional()
  @IsString()
  AGENDA_API_KEY?: string;

  /** Signs the agenda service's webhooks (HMAC-SHA256). */
  @IsOptional()
  @IsString()
  @MinLength(16)
  AGENDA_WEBHOOK_SECRET?: string;

  @IsInt()
  @Min(500)
  @Max(30000)
  AGENDA_API_TIMEOUT_MS = 5000;

  /** How often cancellations not yet released in the agenda service are retried. */
  @IsInt()
  @Min(5000)
  @Max(3_600_000)
  AGENDA_SWEEP_INTERVAL_MS = 60_000;

  /** How often the shared agenda is searched for bookings no appointment holds. */
  @IsInt()
  @Min(60_000)
  @Max(86_400_000)
  AGENDA_ORPHAN_SWEEP_INTERVAL_MS = 600_000;

  /** `local` (default): confirmation, cancellation and reminder e-mails go out by SMTP here. */
  @IsEnum(NotifyDriverName)
  NOTIFY_DRIVER = NotifyDriverName.Local;

  @IsOptional()
  @IsUrl({ require_tld: false })
  NOTIFICA_API_URL?: string;

  @IsOptional()
  @IsString()
  NOTIFICA_API_KEY?: string;

  @IsInt()
  @Min(500)
  @Max(30000)
  NOTIFICA_API_TIMEOUT_MS = 5000;

  /** How often appointments about a day away are searched for patients to remind. */
  @IsInt()
  @Min(10_000)
  @Max(3_600_000)
  REMINDER_SWEEP_INTERVAL_MS = 300_000;

  /** `local` (default): receipts are drawn here. */
  @IsEnum(PdfDriverName)
  PDF_DRIVER = PdfDriverName.Local;

  @IsOptional()
  @IsUrl({
    require_tld: false,
    require_protocol: true,
    protocols: ['http', 'https'],
    disallow_auth: true,
  })
  DOC_FORGE_URL?: string;

  @IsOptional()
  @IsString()
  DOC_FORGE_KEY?: string;

  /** Past it the receipt is drawn here: somebody is waiting for the download. */
  @IsInt()
  @Min(500)
  @Max(30000)
  DOC_FORGE_TIMEOUT_MS = 8000;
}

const BOOLEAN_KEYS = new Set<keyof EnvironmentVariables>([
  'DATABASE_SSL',
  'DATABASE_MIGRATIONS_RUN',
  'MAIL_SECURE',
  'API_DOCS_ENABLED',
]);

const INTEGER_KEYS = new Set<keyof EnvironmentVariables>([
  'PORT',
  'DATABASE_PORT',
  'JWT_EXPIRATION',
  'LOGIN_RATE_LIMIT',
  'REDIS_PORT',
  'MAIL_PORT',
  'AI_TIMEOUT_MS',
  'AI_MAX_RETRIES',
  'AI_DAILY_REQUESTS_PER_CLINIC',
  'AI_TOTAL_TIMEOUT_MS',
  'AI_CHAT_CONTEXT_CHARS',
  'AGENDA_API_TIMEOUT_MS',
  'AGENDA_SWEEP_INTERVAL_MS',
  'AGENDA_ORPHAN_SWEEP_INTERVAL_MS',
  'NOTIFICA_API_TIMEOUT_MS',
  'REMINDER_SWEEP_INTERVAL_MS',
  'DOC_FORGE_TIMEOUT_MS',
]);

const DECIMAL_KEYS = new Set<keyof EnvironmentVariables>([
  'AI_PRICE_INPUT_PER_MTOK',
  'AI_PRICE_OUTPUT_PER_MTOK',
  'AI_DAILY_COST_USD_PER_CLINIC',
  'EMBEDDINGS_PRICE_PER_MTOK',
]);

/**
 * Parses and validates `process.env`. Empty strings count as "not set" so the
 * defaults above apply, and the app refuses to boot with a readable list of
 * every invalid variable instead of failing later at first use.
 */
export function validateEnvironment(
  raw: Record<string, unknown>,
): EnvironmentVariables {
  const input: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined || value === '') continue;
    const typedKey = key as keyof EnvironmentVariables;

    if (BOOLEAN_KEYS.has(typedKey) && typeof value === 'string') {
      input[key] = ['true', '1', 'yes'].includes(value.toLowerCase())
        ? true
        : ['false', '0', 'no'].includes(value.toLowerCase())
          ? false
          : value;
    } else if (INTEGER_KEYS.has(typedKey) && typeof value === 'string') {
      input[key] = /^\d+$/.test(value) ? Number(value) : value;
    } else if (DECIMAL_KEYS.has(typedKey) && typeof value === 'string') {
      input[key] = /^\d+(\.\d+)?$/.test(value) ? Number(value) : value;
    } else {
      input[key] = value;
    }
  }

  const env = plainToInstance(EnvironmentVariables, input, {
    exposeDefaultValues: true,
  });

  const errors = validateSync(env, { skipMissingProperties: false });
  const messages = errors.flatMap((error) =>
    Object.values(error.constraints ?? {}).map(
      (message) => `${error.property}: ${message}`,
    ),
  );

  if (env.NODE_ENV === Environment.Production) {
    if (KNOWN_PLACEHOLDER_SECRETS.has(env.JWT_SECRET)) {
      messages.push('JWT_SECRET: placeholder secret is not allowed');
    } else if ((env.JWT_SECRET ?? '').length < 32) {
      messages.push(
        'JWT_SECRET: must be at least 32 characters long in production',
      );
    }
  }

  const remoteAi =
    env.AI_PROVIDER === AiProviderName.Anthropic ||
    env.AI_PROVIDER === AiProviderName.OpenAi;
  if (remoteAi && !env.AI_API_KEY) {
    messages.push(`AI_API_KEY: required when AI_PROVIDER=${env.AI_PROVIDER}`);
  }
  if (
    env.EMBEDDINGS_PROVIDER === EmbeddingsProviderName.OpenAi &&
    (!env.EMBEDDINGS_API_KEY || !env.EMBEDDINGS_MODEL)
  ) {
    messages.push(
      'EMBEDDINGS_API_KEY/EMBEDDINGS_MODEL: required when EMBEDDINGS_PROVIDER=openai',
    );
  }
  if (env.AI_DAILY_COST_USD_PER_CLINIC > 0) {
    if (
      !env.AI_PRICE_INPUT_PER_MTOK &&
      !env.AI_PRICE_OUTPUT_PER_MTOK &&
      !env.EMBEDDINGS_PRICE_PER_MTOK
    ) {
      messages.push(
        'AI_DAILY_COST_USD_PER_CLINIC: needs AI_PRICE_*_PER_MTOK or EMBEDDINGS_PRICE_PER_MTOK, otherwise every call costs 0',
      );
    }
    if (env.AI_DAILY_COST_USD_PER_CLINIC < 0.000001) {
      messages.push(
        'AI_DAILY_COST_USD_PER_CLINIC: below US$ 0.000001 (use 0 for no cap)',
      );
    }
  }
  if (remoteAi && !env.AI_MODEL) {
    messages.push(`AI_MODEL: required when AI_PROVIDER=${env.AI_PROVIDER}`);
  }
  if (
    env.NODE_ENV === Environment.Production &&
    env.AI_BASE_URL &&
    !env.AI_BASE_URL.startsWith('https://')
  ) {
    messages.push('AI_BASE_URL: health data only travels over https');
  }
  if (
    env.NODE_ENV === Environment.Production &&
    env.AI_PROVIDER === AiProviderName.Fake
  ) {
    messages.push(
      'AI_PROVIDER: the fake provider is not allowed in production',
    );
  }

  if (
    env.SCHEDULING_DRIVER === SchedulingDriverName.AgendaApi &&
    (!env.AGENDA_API_URL || !env.AGENDA_API_KEY)
  ) {
    messages.push(
      'AGENDA_API_URL/AGENDA_API_KEY: required when SCHEDULING_DRIVER=agenda-api',
    );
  }

  if (
    env.NOTIFY_DRIVER === NotifyDriverName.NotificaApi &&
    (!env.NOTIFICA_API_URL || !env.NOTIFICA_API_KEY)
  ) {
    messages.push(
      'NOTIFICA_API_URL/NOTIFICA_API_KEY: required when NOTIFY_DRIVER=notifica-api',
    );
  }

  if (
    env.PDF_DRIVER === PdfDriverName.DocForge &&
    (!env.DOC_FORGE_URL || !env.DOC_FORGE_KEY)
  ) {
    messages.push(
      'DOC_FORGE_URL/DOC_FORGE_KEY: required when PDF_DRIVER=doc-forge',
    );
  }

  // Without it every webhook is refused, so cancellations made in the shared
  // agenda would silently never reach this clinic.
  if (
    env.SCHEDULING_DRIVER === SchedulingDriverName.AgendaApi &&
    !env.AGENDA_WEBHOOK_SECRET
  ) {
    messages.push(
      'AGENDA_WEBHOOK_SECRET: required when SCHEDULING_DRIVER=agenda-api',
    );
  }

  if (messages.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n  - ${messages.join('\n  - ')}`,
    );
  }

  return env;
}
