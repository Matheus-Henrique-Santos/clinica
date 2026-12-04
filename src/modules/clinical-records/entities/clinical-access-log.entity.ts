import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export enum ClinicalRecordType {
  EVOLUTION = 'evolution',
  ASSESSMENT = 'assessment',
  PATIENT_RECORD = 'patient_record',
}

export enum ClinicalAccessAction {
  LIST = 'list',
  VIEW = 'view',
  CREATE = 'create',
  UPDATE = 'update',
  SIGN = 'sign',
  ADDENDUM = 'addendum',
  DISCARD = 'discard',
}

/**
 * Who read or changed which health record, and when (LGPD art. 37: record
 * of processing operations on sensitive data). Append-only, enforced by a
 * database trigger.
 */
@Entity('clinical_access_logs')
@Index(['clinicId', 'patientId', 'createdAt'])
export class ClinicalAccessLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column({ type: 'uuid' })
  userId: string;

  /** Null for clinic-wide listings that are not about one patient. */
  @Column({ type: 'uuid', nullable: true })
  patientId: string | null;

  @Column({ type: 'enum', enum: ClinicalRecordType })
  recordType: ClinicalRecordType;

  @Column({ type: 'uuid', nullable: true })
  recordId: string | null;

  @Column({ type: 'enum', enum: ClinicalAccessAction })
  action: ClinicalAccessAction;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
