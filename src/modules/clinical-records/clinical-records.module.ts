import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Professional } from '../professionals/entities/professional.entity';
import { AssessmentController } from './controllers/assessment.controller';
import { EvolutionController } from './controllers/evolution.controller';
import { PatientRecordController } from './controllers/patient-record.controller';
import { ClinicalAccessLog } from './entities/clinical-access-log.entity';
import { ClinicalAddendum } from './entities/clinical-addendum.entity';
import { Evolution } from './entities/evolution.entity';
import { PatientAssessment } from './entities/patient-assessment.entity';
import { AssessmentService } from './services/assessment.service';
import { ClinicalRecordWorkflow } from './services/clinical-record-workflow.service';
import { EvolutionService } from './services/evolution.service';
import { PatientRecordService } from './services/patient-record.service';

/** Patient chart: assessments, SOAP evolutions, addenda and access trail. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Evolution,
      PatientAssessment,
      ClinicalAddendum,
      ClinicalAccessLog,
      Professional,
    ]),
  ],
  providers: [
    ClinicalRecordWorkflow,
    EvolutionService,
    AssessmentService,
    PatientRecordService,
  ],
  controllers: [
    EvolutionController,
    AssessmentController,
    PatientRecordController,
  ],
  exports: [EvolutionService],
})
export class ClinicalRecordsModule {}
