import { Logger } from '@nestjs/common';
import { AppDataSource } from '../../config/data-source';
import { DEMO_PASSWORD, seedDemoData, shouldSeedDemo } from './demo.seed';
import {
  DEV_PASSWORD,
  DEV_USERNAME,
  seedDevUser,
  shouldSeedDevUser,
} from './dev-user.seed';

async function main() {
  const logger = new Logger('Seed');
  if (!shouldSeedDemo(process.env)) {
    logger.warn(
      'NODE_ENV=production: a clínica de demonstração e o usuário de desenvolvimento não são criados.',
    );
    return;
  }
  await AppDataSource.initialize();

  try {
    const result = await seedDemoData(AppDataSource);
    logger.log(
      result.created
        ? `Clínica de demonstração criada (${result.clinicId}). Login: dona@controlador-agendas.local / ${DEMO_PASSWORD}`
        : 'Clínica de demonstração já existe; os dados dela ficam como estão.',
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
