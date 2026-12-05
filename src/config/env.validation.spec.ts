import { Environment, validateEnvironment } from './env.validation';

describe('validateEnvironment', () => {
  const base = {
    DATABASE_USERNAME: 'zenfisio',
    DATABASE_PASSWORD: 'zenfisio',
    DATABASE_NAME: 'zenfisio',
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

  it('lists every missing or invalid variable at once', () => {
    expect(() =>
      validateEnvironment({ PORT: 'abc', NODE_ENV: 'staging' }),
    ).toThrow(
      /NODE_ENV[\s\S]*PORT[\s\S]*DATABASE_USERNAME[\s\S]*DATABASE_PASSWORD[\s\S]*DATABASE_NAME[\s\S]*JWT_SECRET/,
    );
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
