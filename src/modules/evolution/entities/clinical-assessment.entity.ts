import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { RecordStatus } from '../domain/clinical-record';

export enum AssessmentKind {
  INITIAL = 'initial',
  REASSESSMENT = 'reassessment',
}

/** Anamnesis and physical-therapy evaluation (initial or follow-up). */
@Entity('clinical_assessments')
@Index(['clinicId', 'patientId'])
export class ClinicalAssessment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column()
  patientId: string;

  @Column()
  professionalId: string;

  @Column({ type: 'enum', enum: AssessmentKind })
  kind: AssessmentKind;

  @Column({ type: 'date' })
  assessmentDate: string;

  @Column({ type: 'text', nullable: true })
  chiefComplaint: string | null;

  @Column({ type: 'text', nullable: true })
  historyOfPresentIllness: string | null;

  @Column({ type: 'text', nullable: true })
  pastHistory: string | null;

  @Column({ type: 'text', nullable: true })
  medications: string | null;

  @Column({ type: 'text', nullable: true })
  allergies: string | null;

  @Column({ type: 'text', nullable: true })
  physicalExam: string | null;

  @Column({ type: 'text', nullable: true })
  functionalTests: string | null;

  @Column({ type: 'text', nullable: true })
  physioDiagnosis: string | null;

  @Column({ type: 'text', nullable: true })
  goals: string | null;

  @Column({ type: 'enum', enum: RecordStatus, default: RecordStatus.DRAFT })
  status: RecordStatus;

  @Column()
  authorUserId: string;

  @Column({ type: 'timestamp', nullable: true })
  signedAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  signedByUserId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  contentHash: string | null;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
