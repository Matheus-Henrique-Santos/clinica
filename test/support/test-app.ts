import { INestApplication } from '@nestjs/common';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/configure-app';

export interface TestApp {
  app: INestApplication<App>;
  http: () => ReturnType<typeof request>;
  close: () => Promise<void>;
}

/**
 * Boots the real AppModule on a freshly migrated test database. `beforeInit`
 * runs where `main.ts` mounts extras such as the API docs: routes added after
 * `init()` would sit behind Nest's not-found handler.
 */
export async function createTestApp(
  options: {
    beforeInit?: (app: INestApplication<App>) => void;
    /** Swaps providers, e.g. a fixed clock. */
    override?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
  } = {},
): Promise<TestApp> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  const moduleRef = await (options.override?.(builder) ?? builder).compile();

  const app = moduleRef.createNestApplication<INestApplication<App>>({
    rawBody: true,
  });
  configureApp(app);
  options.beforeInit?.(app);
  await app.init();

  const dataSource = app.get(DataSource);
  await dataSource.dropDatabase();
  await dataSource.runMigrations({ transaction: 'each' });

  return {
    app,
    http: () => request(app.getHttpServer()),
    close: () => app.close(),
  };
}

export interface Session {
  token: string;
  userId: string;
}

let sequence = 0;

/** Registers a fresh account through the public endpoint. */
export async function signUp(
  testApp: TestApp,
  firstName: string,
): Promise<Session & { email: string }> {
  const email = `${firstName.toLowerCase()}.${++sequence}@example.test`;
  const response = await testApp
    .http()
    .post('/auth/register')
    .send({ email, password: 'senha-forte-123', firstName, lastName: 'Teste' })
    .expect(201);

  const body = response.body as {
    access_token: string;
    user: { id: string };
  };
  return { token: body.access_token, userId: body.user.id, email };
}

/** What `firstAccess` puts in the place of the password handed out. */
export const OWN_PASSWORD = 'minha-senha-propria';

/**
 * Signs in and returns the token. With a password the owner handed out, also
 * creates one's own, as the API asks before anything else.
 */
export async function firstAccess(
  testApp: TestApp,
  login: string,
  password = '',
): Promise<string> {
  const response = await testApp
    .http()
    .post('/auth/login')
    .send({ login, password })
    .expect(201);
  const { access_token, user } = response.body as {
    access_token: string;
    user: { mustChangePassword: boolean };
  };
  if (!user.mustChangePassword) return access_token;

  const changed = await testApp
    .http()
    .post('/auth/password')
    .set({ Authorization: `Bearer ${access_token}` })
    .send({ currentPassword: password, newPassword: OWN_PASSWORD })
    .expect(200);
  return (changed.body as { access_token: string }).access_token;
}
