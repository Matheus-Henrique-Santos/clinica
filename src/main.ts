import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { appConfig } from './config';
import { configureApp } from './configure-app';
import { API_DOCS_PATH, setupApiDocs } from './openapi/setup-api-docs';
import { TOTAL_COUNT_HEADER } from './shared/pagination/page.query';

async function bootstrap() {
  const config = appConfig();
  const app = await NestFactory.create(AppModule, {
    // Webhook signatures are checked against the exact bytes received.
    rawBody: true,
  });

  configureApp(app);
  app.enableCors({
    origin: config.corsOrigins,
    exposedHeaders: [TOTAL_COUNT_HEADER, 'Content-Disposition'],
  });
  app.enableShutdownHooks();
  if (config.apiDocs) setupApiDocs(app);

  await app.listen(config.port);
  const logger = new Logger('Bootstrap');
  logger.log(`API ouvindo em ${config.apiUrl}`);
  if (config.apiDocs)
    logger.log(`Documentação em ${config.apiUrl}/${API_DOCS_PATH}`);
}
void bootstrap();
