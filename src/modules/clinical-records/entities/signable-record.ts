import {
  Column,
  CreateDateColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { RecordStatus } from '../domain/signature';

/**
 * Columns shared by assessments and evolutions. Once `status` is `signed`
 * the row is frozen by a database trigger (see the ClinicalRecords
 * migration); corrections go to `clinical_addenda`.
 */
export abstract class SignableRecord {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column()
  patientId: string;

  @Column()
  professionalId: string;

  /** User who wrote the draft; only this user may edit or sign it. */
  @Column({ type: 'uuid', nullable: true })
  authorUserId: string | null;

  @Column({ type: 'enum', enum: RecordStatus, default: RecordStatus.DRAFT })
  status: RecordStatus;

  @Column({ type: 'timestamptz', nullable: true })
  signedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  signedByUserId: string | null;

  /** SHA-256 of the signed content, recomputed on read. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  contentHash: string | null;

  /** Imported from before signatures existed; read-only, never "signed". */
  @Column({ default: false })
  legacy: boolean;

  @Column({ type: 'smallint', nullable: true })
  painLevel: number | null;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
