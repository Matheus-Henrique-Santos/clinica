import { Logger } from '@nestjs/common';
import { AppDataSource } from '../../config/data-source';
import { DEMO_PASSWORD, seedDemoData } from './demo.seed';
import {
  DEV_PASSWORD,
  DEV_USERNAME,
  seedDevUser,
  shouldSeedDevUser,
} from './dev-user.seed';

async function main() {
  const logger = new Logger('Seed');
  await AppDataSource.initialize();

  try {
    const result = await seedDemoData(AppDataSource);
    logger.log(
      result.created
        ? `Clínica de demonstração criada (${result.clinicId}). Login: dona@zenfisio.local / ${DEMO_PASSWORD}`
        : 'Clínica de demonstração já existe; nada foi alterado.',
    );

    if (shouldSeedDevUser(process.env)) {
      const dev = await seedDevUser(AppDataSource, result.clinicId);
      logger.log(
        dev.created
          ? `Usuário de desenvolvimento criado. Login: ${DEV_USERNAME} / ${DEV_PASSWORD}`
          : `Usuário de desenvolvimento já existe (${DEV_USERNAME}).`,
      );
    }
  } finally {
    await AppDataSource.destroy();
  }
}

void main();
