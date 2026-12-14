import { INestApplication } from '@nestjs/common';
import { SwaggerModule } from '@nestjs/swagger';
import { OpenApiDocumentFactory } from './openapi-document.factory';

export const API_DOCS_PATH = 'docs';

/**
 * Serves Swagger UI at `/docs` and the raw spec at `/docs/openapi.json`.
 * The document is built once, after every module is registered.
 */
export function setupApiDocs(app: INestApplication): void {
  const document = app.get(OpenApiDocumentFactory).create(app);

  SwaggerModule.setup(API_DOCS_PATH, app, document, {
    jsonDocumentUrl: `${API_DOCS_PATH}/openapi.json`,
    yamlDocumentUrl: `${API_DOCS_PATH}/openapi.yaml`,
    customSiteTitle: 'controlador_agendas API',
    swaggerOptions: { persistAuthorization: true, tagsSorter: 'alpha' },
  });
}
