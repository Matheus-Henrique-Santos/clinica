import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { appConfig } from './config';
import { configureApp } from './configure-app';

async function bootstrap() {
  const config = appConfig();
  const app = await NestFactory.create(AppModule);

  configureApp(app);
  app.enableCors({ origin: config.corsOrigins });
  app.enableShutdownHooks();

  await app.listen(config.port);
  new Logger('Bootstrap').log(`API ouvindo em ${config.apiUrl}`);
}
void bootstrap();
