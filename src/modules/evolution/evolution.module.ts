import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Evolution } from './entities/evolution.entity';
import { ClinicalAssessment } from './entities/clinical-assessment.entity';
import { ClinicalAddendum } from './entities/clinical-addendum.entity';
import { ClinicalAccessLog } from './entities/clinical-access-log.entity';
import { ClinicalRecordsService } from './services/clinical-records.service';
import { PatientRecordService } from './services/patient-record.service';
import {
  AssessmentController,
  EvolutionController,
  PatientRecordController,
} from './controllers/evolution.controller';

/** Patient record (prontuário): evolutions, assessments, addenda, access log. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Evolution,
      ClinicalAssessment,
      ClinicalAddendum,
      ClinicalAccessLog,
    ]),
  ],
  providers: [ClinicalRecordsService, PatientRecordService],
  controllers: [
    EvolutionController,
    AssessmentController,
    PatientRecordController,
  ],
  exports: [ClinicalRecordsService, PatientRecordService],
})
export class EvolutionModule {}
