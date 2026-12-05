import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { appConfig } from './config';
import { configureApp } from './configure-app';
import { API_DOCS_PATH, setupApiDocs } from './openapi/setup-api-docs';

async function bootstrap() {
  const config = appConfig();
  const app = await NestFactory.create(AppModule);

  configureApp(app);
  app.enableCors({ origin: config.corsOrigins });
  app.enableShutdownHooks();
  if (config.apiDocs) setupApiDocs(app);

  await app.listen(config.port);
  const logger = new Logger('Bootstrap');
  logger.log(`API ouvindo em ${config.apiUrl}`);
  if (config.apiDocs)
    logger.log(`Documentação em ${config.apiUrl}/${API_DOCS_PATH}`);
}
void bootstrap();
