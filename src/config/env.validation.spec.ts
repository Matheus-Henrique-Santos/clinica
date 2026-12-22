import { Environment, validateEnvironment } from './env.validation';

describe('validateEnvironment', () => {
  const base = {
    DATABASE_USERNAME: 'controlador_agendas',
    DATABASE_PASSWORD: 'controlador_agendas',
    DATABASE_NAME: 'controlador_agendas',
    JWT_SECRET: 'a-development-secret',
  };

  it('applies defaults and coerces numbers and booleans', () => {
    const env = validateEnvironment({
      ...base,
      PORT: '4000',
      DATABASE_MIGRATIONS_RUN: 'true',
      MAIL_SECURE: '0',
      REDIS_PASSWORD: '',
    });

    expect(env.NODE_ENV).toBe(Environment.Development);
    expect(env.PORT).toBe(4000);
    expect(env.DATABASE_PORT).toBe(5432);
    expect(env.DATABASE_MIGRATIONS_RUN).toBe(true);
    expect(env.MAIL_SECURE).toBe(false);
    expect(env.REDIS_PASSWORD).toBeUndefined();
  });

  it('refuses a spend cap that nothing can reach', () => {
    expect(validateEnvironment(base).AI_DAILY_COST_USD_PER_CLINIC).toBe(0);
    expect(() =>
      validateEnvironment({ ...base, AI_DAILY_COST_USD_PER_CLINIC: '5' }),
    ).toThrow(/every call costs 0/);
    expect(() =>
      validateEnvironment({
        ...base,
        AI_DAILY_COST_USD_PER_CLINIC: '0.0000001',
        AI_PRICE_INPUT_PER_MTOK: '3',
      }),
    ).toThrow(/use 0 for no cap/);
    const env = validateEnvironment({
      ...base,
      AI_DAILY_COST_USD_PER_CLINIC: '2.5',
      EMBEDDINGS_PRICE_PER_MTOK: '0.02',
      AI_TOTAL_TIMEOUT_MS: '30000',
      AI_CHAT_CONTEXT_CHARS: '12000',
    });
    expect(env).toMatchObject({
      AI_DAILY_COST_USD_PER_CLINIC: 2.5,
      EMBEDDINGS_PRICE_PER_MTOK: 0.02,
      AI_TOTAL_TIMEOUT_MS: 30000,
      AI_CHAT_CONTEXT_CHARS: 12000,
    });
  });

  it('keeps notifications local by default and requires URL and key for notifica-api', () => {
    expect(validateEnvironment(base).NOTIFY_DRIVER).toBe('local');
    expect(() =>
      validateEnvironment({
        ...base,
        NOTIFY_DRIVER: 'notifica-api',
        NOTIFICA_API_URL: 'http://notifica:8090',
      }),
    ).toThrow(/NOTIFICA_API_URL\/NOTIFICA_API_KEY/);
    const env = validateEnvironment({
      ...base,
      NOTIFY_DRIVER: 'notifica-api',
      NOTIFICA_API_URL: 'http://notifica:8090',
      NOTIFICA_API_KEY: 'nt_live_123',
      NOTIFICA_API_TIMEOUT_MS: '2000',
    });
    expect(env.NOTIFICA_API_TIMEOUT_MS).toBe(2000);
    expect(() =>
      validateEnvironment({ ...base, NOTIFY_DRIVER: 'sms' }),
    ).toThrow(/NOTIFY_DRIVER/);
  });

  it('draws PDFs here by default and requires URL and key for doc-forge', () => {
    expect(validateEnvironment(base).PDF_DRIVER).toBe('local');
    expect(() =>
      validateEnvironment({ ...base, PDF_DRIVER: 'doc-forge' }),
    ).toThrow(/DOC_FORGE_URL\/DOC_FORGE_KEY/);
    expect(
      validateEnvironment({
        ...base,
        PDF_DRIVER: 'doc-forge',
        DOC_FORGE_URL: 'http://forge:8100',
        DOC_FORGE_KEY: 'df_live_123',
        DOC_FORGE_TIMEOUT_MS: '2000',
      }).DOC_FORGE_TIMEOUT_MS,
    ).toBe(2000);
    for (const url of ['forge:8100', 'ftp://forge', 'http://u:s@forge:8100']) {
      expect(() =>
        validateEnvironment({
          ...base,
          PDF_DRIVER: 'doc-forge',
          DOC_FORGE_URL: url,
          DOC_FORGE_KEY: 'df_live_123',
        }),
      ).toThrow(/DOC_FORGE_URL/);
    }
  });

  it('lists every missing or invalid variable at once', () => {
    expect(() =>
      validateEnvironment({ PORT: 'abc', NODE_ENV: 'staging' }),
    ).toThrow(
      /NODE_ENV[\s\S]*PORT[\s\S]*DATABASE_USERNAME[\s\S]*DATABASE_PASSWORD[\s\S]*DATABASE_NAME[\s\S]*JWT_SECRET/,
    );
  });

  it('keeps the agenda local by default and requires URL and key for the agenda service', () => {
    expect(validateEnvironment(base).SCHEDULING_DRIVER).toBe('local');
    expect(() =>
      validateEnvironment({ ...base, SCHEDULING_DRIVER: 'agenda-api' }),
    ).toThrow(/AGENDA_API_URL\/AGENDA_API_KEY/);

    const env = validateEnvironment({
      ...base,
      SCHEDULING_DRIVER: 'agenda-api',
      AGENDA_API_URL: 'http://agenda:3000',
      AGENDA_API_KEY: 'ag_live_123',
      AGENDA_WEBHOOK_SECRET: 'whsec_0123456789abcdef',
      AGENDA_API_TIMEOUT_MS: '3000',
    });
    expect(env.AGENDA_API_TIMEOUT_MS).toBe(3000);
    expect(env.AGENDA_SWEEP_INTERVAL_MS).toBe(60_000);
  });

  it('refuses the agenda service without the webhook secret', () => {
    expect(() =>
      validateEnvironment({
        ...base,
        SCHEDULING_DRIVER: 'agenda-api',
        AGENDA_API_URL: 'http://agenda:3000',
        AGENDA_API_KEY: 'ag_live_123',
      }),
    ).toThrow(/AGENDA_WEBHOOK_SECRET: required/);
  });

  it('rejects a short JWT secret in production', () => {
    expect(() =>
      validateEnvironment({ ...base, NODE_ENV: 'production' }),
    ).toThrow(/at least 32 characters/);
  });

  it('rejects the example placeholder secret in production', () => {
    expect(() =>
      validateEnvironment({
        ...base,
        NODE_ENV: 'production',
        JWT_SECRET: 'your_super_secret_jwt_key_change_this_in_production',
      }),
    ).toThrow(/placeholder secret/);
  });

  it('accepts a strong secret in production', () => {
    const env = validateEnvironment({
      ...base,
      NODE_ENV: 'production',
      JWT_SECRET: 'x'.repeat(48),
    });

    expect(env.NODE_ENV).toBe(Environment.Production);
  });

  it('leaves the API docs flag unset unless given', () => {
    expect(validateEnvironment(base).API_DOCS_ENABLED).toBeUndefined();
    expect(
      validateEnvironment({ ...base, API_DOCS_ENABLED: 'false' })
        .API_DOCS_ENABLED,
    ).toBe(false);
  });

  it('rejects an invalid boolean flag', () => {
    expect(() =>
      validateEnvironment({ ...base, DATABASE_SSL: 'maybe' }),
    ).toThrow(/DATABASE_SSL/);
  });
});
