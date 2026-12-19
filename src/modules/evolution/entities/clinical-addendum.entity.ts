import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { RecordType } from '../domain/clinical-record';

/** Append-only correction or complement to a signed record. */
@Entity('clinical_addenda')
@Index(['recordType', 'recordId'])
export class ClinicalAddendum {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column()
  patientId: string;

  @Column({ type: 'enum', enum: RecordType })
  recordType: RecordType;

  @Column({ type: 'uuid' })
  recordId: string;

  @Column({ type: 'text' })
  text: string;

  @Column()
  authorUserId: string;

  @Column()
  authorProfessionalId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
