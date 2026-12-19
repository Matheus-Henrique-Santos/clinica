import type { OpenAPIObject, OperationObject } from '@nestjs/swagger';
import { OpenApiDocumentFactory } from '../src/openapi/openapi-document.factory';
import { setupApiDocs } from '../src/openapi/setup-api-docs';
import { createTestApp, TestApp } from './support/test-app';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const METHODS: Method[] = ['get', 'post', 'put', 'patch', 'delete'];

interface ExpressLayer {
  route?: { path: string; methods: Record<string, boolean> };
}

/** Routes that answer without a token; everything else needs the JWT. */
/** No JWT: the agenda webhook is authenticated by its HMAC signature. */
const PUBLIC_ROUTES = [
  'GET /',
  'POST /auth/login',
  'POST /auth/register',
  'POST /integrations/agenda/webhook',
];

const SAMPLE_ID = '00000000-0000-4000-8000-000000000000';

/** The served spec must describe exactly the routes the API exposes. */
describe('OpenAPI document (e2e)', () => {
  let t: TestApp;
  let document: OpenAPIObject;

  const operations = () =>
    Object.entries(document.paths).flatMap(([path, item]) =>
      METHODS.filter((method) => item[method]).map((method) => ({
        key: `${method.toUpperCase()} ${path}`,
        method,
        path,
        operation: item[method] as OperationObject,
      })),
    );

  const operation = (key: string) => {
    const found = operations().find((entry) => entry.key === key);
    if (!found) throw new Error(`${key} is not documented`);
    return found.operation;
  };

  beforeAll(async () => {
    t = await createTestApp({ beforeInit: (app) => setupApiDocs(app) });
    document = (await t.http().get('/docs/openapi.json').expect(200))
      .body as OpenAPIObject;
  });

  afterAll(() => t.close());

  it('documents every registered route and nothing else', () => {
    const express = t.app.getHttpAdapter().getInstance() as {
      router: { stack: ExpressLayer[] };
    };
    const registered = express.router.stack
      .flatMap((layer) =>
        layer.route
          ? Object.keys(layer.route.methods).map(
              (method) =>
                `${method.toUpperCase()} ${layer.route!.path.replace(/:(\w+)/g, '{$1}')}`,
            )
          : [],
      )
      .filter((route) => !/ \/docs(\/|$)/.test(route));

    expect(
      operations()
        .map((entry) => entry.key)
        .sort(),
    ).toEqual([...new Set(registered)].sort());
  });

  it('serves the same document the factory builds', () => {
    const built = t.app.get(OpenApiDocumentFactory).create(t.app);
    expect(built).toEqual(document);
  });

  it('serves Swagger UI', async () => {
    const response = await t.http().get('/docs').expect(200);
    expect(response.text).toContain('controlador_agendas API');
  });

  it('marks exactly the public routes as not needing a token', () => {
    const publicKeys = operations()
      .filter((entry) => entry.operation.security?.length === 0)
      .map((entry) => entry.key)
      .sort();
    expect(publicKeys).toEqual([...PUBLIC_ROUTES].sort());

    for (const entry of operations()) {
      if (PUBLIC_ROUTES.includes(entry.key)) continue;
      expect([entry.key, entry.operation.security]).toEqual([
        entry.key,
        [{ jwt: [] }],
      ]);
      expect(entry.operation.responses['401']).toBeDefined();
    }
  });

  it('every route it calls protected really refuses a request without token', async () => {
    for (const entry of operations()) {
      if (PUBLIC_ROUTES.includes(entry.key)) continue;
      const url = entry.path.replace(/\{\w+\}/g, SAMPLE_ID);
      const response = await t.http()[entry.method](url);
      expect([entry.key, response.status]).toEqual([entry.key, 401]);
    }
  });

  it('documents the roles enforced by @Roles and clinic membership', () => {
    const createProfessional = operation(
      'POST /clinics/{clinicId}/professionals',
    ) as OperationObject & { 'x-roles'?: string[] };
    expect(createProfessional['x-roles']).toEqual(['clinic_owner']);
    expect(createProfessional.description).toContain('clinic_owner');
    expect(createProfessional.responses['403']).toBeDefined();

    const listPatients = operation('GET /clinics/{clinicId}/patients') as
      (OperationObject & { 'x-roles'?: string[] }) | undefined;
    expect(listPatients?.['x-roles']).toBeUndefined();
    const forbidden = listPatients?.responses['403'] as
      { description: string } | undefined;
    expect(forbidden?.description).toMatch(/clínica/);
  });

  it('tags every operation and resolves every schema reference', () => {
    for (const entry of operations()) {
      expect([entry.key, entry.operation.tags?.length]).toEqual([entry.key, 1]);
    }

    const schemas = document.components?.schemas ?? {};
    const refs = JSON.stringify(document).match(
      /#\/components\/schemas\/[^"]+/g,
    );
    for (const ref of new Set(refs ?? [])) {
      expect(schemas[ref.split('/').pop()!]).toBeDefined();
    }
  });

  it('lists the fields of every request body', () => {
    const schemas = document.components?.schemas as Record<
      string,
      { properties?: object }
    >;
    for (const {
      key,
      operation: { requestBody },
    } of operations()) {
      const ref = (
        requestBody as
          { content: Record<string, { schema: { $ref?: string } }> } | undefined
      )?.content['application/json']?.schema.$ref;
      if (!ref) continue;
      const properties = schemas[ref.split('/').pop()!].properties ?? {};
      expect([key, Object.keys(properties).length > 0]).toEqual([key, true]);
    }
  });

  it('describes request bodies from the validated DTOs', () => {
    const body = operation('POST /auth/register').requestBody as {
      content: Record<string, { schema: { $ref: string } }>;
    };
    const name = body.content['application/json'].schema.$ref.split('/').pop()!;
    const schema = document.components!.schemas![name] as {
      required: string[];
      properties: Record<string, { type?: string; format?: string }>;
    };

    expect(schema.required).toEqual(
      expect.arrayContaining(['email', 'password']),
    );
    expect(schema.properties.email.format).toBe('email');
    expect(schema.properties).not.toHaveProperty('role');
  });
});
