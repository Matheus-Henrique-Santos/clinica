import { Logger } from '@nestjs/common';
import { AppDataSource } from '../../config/data-source';
import { DEMO_PASSWORD, seedDemoData } from './demo.seed';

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
  } finally {
    await AppDataSource.destroy();
  }
}

void main();
