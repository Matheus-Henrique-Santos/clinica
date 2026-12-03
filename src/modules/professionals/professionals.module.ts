import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Professional } from './entities/professional.entity';
import { User } from '../auth/entities/user.entity';
import { ProfessionalsService } from './services/professionals/professionals.service';
import { ProfessionalsController } from './controllers/professionals/professionals.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Professional, User])],
  providers: [ProfessionalsService],
  controllers: [ProfessionalsController],
  exports: [ProfessionalsService],
})
export class ProfessionalsModule {}
