import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { RecordStatus } from '../domain/clinical-record';

/**
 * Session note in SOAP format, tied to one appointment. Drafts can be
 * edited by their author; once signed the row is immutable (enforced by a
 * database trigger) and corrections are made with addenda.
 */
@Entity('evolutions')
@Index('idx_clinic_patient', ['clinicId', 'patientId'])
@Index('idx_clinic_appointment', ['clinicId', 'appointmentId'])
@Index('idx_clinic_date', ['clinicId', 'evolutionDate'])
// Legacy notes (no author) may repeat an appointment; new ones may not.
@Index('uq_evolution_active_appointment', ['appointmentId'], {
  unique: true,
  where: '"isActive" AND "authorUserId" IS NOT NULL',
})
export class Evolution {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column()
  appointmentId: string;

  @Column()
  patientId: string;

  @Column()
  professionalId: string;

  /** Session day (clinic's local date). */
  @Column({ type: 'date' })
  evolutionDate: string;

  @Column({ type: 'text', nullable: true })
  subjective: string | null;

  @Column({ type: 'text', nullable: true })
  objective: string | null;

  @Column({ type: 'text', nullable: true })
  assessment: string | null;

  @Column({ type: 'text', nullable: true })
  plan: string | null;

  @Column({ type: 'enum', enum: RecordStatus, default: RecordStatus.DRAFT })
  status: RecordStatus;

  /** User who wrote it (null on records imported before authorship). */
  @Column({ type: 'varchar', nullable: true })
  authorUserId: string | null;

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
