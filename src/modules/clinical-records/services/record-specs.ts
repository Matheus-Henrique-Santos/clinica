import { ClinicalRecordType } from '../entities/clinical-access-log.entity';
import {
  Evolution,
  EVOLUTION_CONTENT_FIELDS,
  EVOLUTION_REQUIRED_TO_SIGN,
} from '../entities/evolution.entity';
import {
  ASSESSMENT_CONTENT_FIELDS,
  ASSESSMENT_REQUIRED_TO_SIGN,
  PatientAssessment,
} from '../entities/patient-assessment.entity';
import type { RecordSpec } from './clinical-record-workflow.service';

export const EVOLUTION_SPEC: RecordSpec<Evolution> = {
  target: Evolution,
  recordType: ClinicalRecordType.EVOLUTION,
  addendumKey: 'evolutionId',
  contentFields: EVOLUTION_CONTENT_FIELDS,
  requiredToSign: EVOLUTION_REQUIRED_TO_SIGN,
  labels: {
    subjective: 'Subjetivo',
    objective: 'Objetivo',
    assessment: 'Avaliação',
    plan: 'Plano',
  },
};

export const ASSESSMENT_SPEC: RecordSpec<PatientAssessment> = {
  target: PatientAssessment,
  recordType: ClinicalRecordType.ASSESSMENT,
  addendumKey: 'assessmentId',
  contentFields: ASSESSMENT_CONTENT_FIELDS,
  requiredToSign: ASSESSMENT_REQUIRED_TO_SIGN,
  labels: {
    chiefComplaint: 'Queixa principal',
    physicalExam: 'Exame físico',
    functionalDiagnosis: 'Diagnóstico cinético-funcional',
    goals: 'Objetivos',
    treatmentPlan: 'Plano de tratamento',
  },
};
