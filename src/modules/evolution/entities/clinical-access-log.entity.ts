import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { RecordType } from '../domain/clinical-record';

export enum RecordAction {
  VIEW = 'view',
  CREATE = 'create',
  UPDATE = 'update',
  SIGN = 'sign',
  ADDENDUM = 'addendum',
  DELETE = 'delete',
}

/**
 * Who opened or changed a patient's record and when (LGPD: health data is
 * sensitive and access must be traceable). Append-only.
 */
@Entity('clinical_access_logs')
@Index(['clinicId', 'patientId', 'createdAt'])
export class ClinicalAccessLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column()
  patientId: string;

  @Column()
  userId: string;

  @Column({ type: 'enum', enum: RecordAction })
  action: RecordAction;

  @Column({ type: 'enum', enum: RecordType, nullable: true })
  recordType: RecordType | null;

  @Column({ type: 'uuid', nullable: true })
  recordId: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
