import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Clinic } from './entities/clinic.entity';
import { User } from '../auth/entities/user.entity';
import { ClinicsService } from './services/clinics/clinics.service';
import { ReceptionistsService } from './services/clinics/receptionists.service';
import { ClinicClosureSweeper } from './services/clinics/clinic-closure.sweeper';
import { ClinicsController } from './controllers/clinics/clinics.controller';
import { ReceptionistsController } from './controllers/clinics/receptionists.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Clinic, User])],
  providers: [ClinicsService, ReceptionistsService, ClinicClosureSweeper],
  controllers: [ClinicsController, ReceptionistsController],
  exports: [ClinicsService],
})
export class ClinicsModule {}
