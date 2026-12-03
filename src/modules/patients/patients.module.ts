import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Patient } from './entities/patient.entity';
import { User } from '../auth/entities/user.entity';
import { PatientsService } from './services/patients/patients.service';
import { PatientsController } from './controllers/patients/patients.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Patient, User])],
  providers: [PatientsService],
  controllers: [PatientsController],
  exports: [PatientsService],
})
export class PatientsModule {}
