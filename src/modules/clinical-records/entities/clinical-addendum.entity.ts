import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Evolution } from './evolution.entity';
import { PatientAssessment } from './patient-assessment.entity';

/**
 * Correction or complement to a signed record. Append-only: a trigger
 * rejects UPDATE and DELETE, so the history reads exactly as written.
 */
@Entity('clinical_addenda')
@Index(['evolutionId'])
@Index(['assessmentId'])
@Check(
  'CHK_clinical_addenda_one_record',
  'num_nonnulls("evolutionId", "assessmentId") = 1',
)
export class ClinicalAddendum {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column({ type: 'uuid', nullable: true })
  evolutionId: string | null;

  @ManyToOne(() => Evolution, (evolution) => evolution.addenda, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'evolutionId' })
  evolution?: Evolution;

  @Column({ type: 'uuid', nullable: true })
  assessmentId: string | null;

  @ManyToOne(() => PatientAssessment, (assessment) => assessment.addenda, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'assessmentId' })
  assessment?: PatientAssessment;

  @Column({ type: 'uuid' })
  authorUserId: string;

  /** Name at the time of writing, so the record reads the same later. */
  @Column({ type: 'varchar', length: 160 })
  authorName: string;

  @Column({ type: 'text' })
  text: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
