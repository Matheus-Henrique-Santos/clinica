import { Check, Column, Entity, Index, OneToMany } from 'typeorm';
import type { CalendarDate } from '../../holidays/domain/calendar-date';
import { ClinicalAddendum } from './clinical-addendum.entity';
import { SignableRecord } from './signable-record';

export enum AssessmentKind {
  INITIAL = 'initial',
  REASSESSMENT = 'reassessment',
}

export const ASSESSMENT_CONTENT_FIELDS = [
  'authorUserId',
  'signedByUserId',
  'patientId',
  'professionalId',
  'appointmentId',
  'kind',
  'assessmentDate',
  'chiefComplaint',
  'historyOfPresentIllness',
  'pastHistory',
  'medications',
  'physicalExam',
  'functionalDiagnosis',
  'goals',
  'treatmentPlan',
  'painLevel',
] as const;

export const ASSESSMENT_REQUIRED_TO_SIGN = [
  'chiefComplaint',
  'physicalExam',
  'functionalDiagnosis',
  'goals',
  'treatmentPlan',
] as const;

/** Anamnesis and physical-therapy assessment (initial or follow-up). */
@Entity('patient_assessments')
@Index(['clinicId', 'patientId', 'assessmentDate'])
@Check('CHK_patient_assessments_pain_level', '"painLevel" BETWEEN 0 AND 10')
@Check(
  'CHK_patient_assessments_signature',
  `"status" <> 'signed' OR ("signedAt" IS NOT NULL AND "signedByUserId" IS NOT NULL AND "contentHash" IS NOT NULL)`,
)
export class PatientAssessment extends SignableRecord {
  /** Session in which the assessment was done, when there was one. */
  @Column({ type: 'varchar', nullable: true })
  appointmentId: string | null;

  @Column({ type: 'enum', enum: AssessmentKind })
  kind: AssessmentKind;

  @Column({ type: 'date' })
  assessmentDate: CalendarDate;

  /** Queixa principal. */
  @Column({ type: 'text', nullable: true })
  chiefComplaint: string | null;

  /** História da doença atual. */
  @Column({ type: 'text', nullable: true })
  historyOfPresentIllness: string | null;

  /** Antecedentes pessoais e familiares, cirurgias. */
  @Column({ type: 'text', nullable: true })
  pastHistory: string | null;

  @Column({ type: 'text', nullable: true })
  medications: string | null;

  /** Inspeção, palpação, ADM, força, testes especiais. */
  @Column({ type: 'text', nullable: true })
  physicalExam: string | null;

  /** Diagnóstico cinético-funcional. */
  @Column({ type: 'text', nullable: true })
  functionalDiagnosis: string | null;

  @Column({ type: 'text', nullable: true })
  goals: string | null;

  @Column({ type: 'text', nullable: true })
  treatmentPlan: string | null;

  @OneToMany(() => ClinicalAddendum, (addendum) => addendum.assessment)
  addenda?: ClinicalAddendum[];
}
