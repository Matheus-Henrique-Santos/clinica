import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Clinic } from './entities/clinic.entity';
import { User } from '../auth/entities/user.entity';
import { ClinicsService } from './services/clinics/clinics.service';
import { ClinicsController } from './controllers/clinics/clinics.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Clinic, User])],
  providers: [ClinicsService],
  controllers: [ClinicsController],
  exports: [ClinicsService],
})
export class ClinicsModule {}
