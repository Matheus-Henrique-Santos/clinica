import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Evolution } from './entities/evolution.entity';
import { EvolutionService } from './services/evolution.service';
import { EvolutionController } from './controllers/evolution.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Evolution])],
  providers: [EvolutionService],
  controllers: [EvolutionController],
  exports: [EvolutionService],
})
export class EvolutionModule {}
