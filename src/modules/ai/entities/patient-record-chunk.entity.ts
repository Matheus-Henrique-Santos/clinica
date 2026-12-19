import {
  Column,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum ChunkSource {
  EVOLUTION = 'evolution',
  ASSESSMENT = 'assessment',
  ADDENDUM = 'addendum',
  SCHEDULE = 'schedule',
}

/**
 * Searchable excerpt of a patient's record (one per evolution, assessment,
 * addendum, plus a schedule summary), with its embedding. Rebuilt from the
 * record whenever the source text changes; never edited by hand.
 */
@Entity('patient_record_chunks')
@Index(['clinicId', 'patientId'])
@Index(['sourceType', 'sourceId'], { unique: true })
export class PatientRecordChunk {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column()
  patientId: string;

  @Column({ type: 'enum', enum: ChunkSource })
  sourceType: ChunkSource;

  @Column({ type: 'uuid' })
  sourceId: string;

  /** Date of the record (clinic's local date). */
  @Column({ type: 'date' })
  sourceDate: string;

  @Column({ type: 'text' })
  content: string;

  /** SHA-256 of `content` + embedder, to skip unchanged sources. */
  @Column({ type: 'varchar', length: 64 })
  contentHash: string;

  @Column({ type: 'varchar', length: 80 })
  embedder: string;

  @Column({ type: 'vector', length: 256 })
  embedding: number[];

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
