import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ChunkSource } from './patient-record-chunk.entity';

export interface ChatCitation {
  /** The [n] marker used in the answer. */
  n: number;
  sourceType: ChunkSource;
  sourceId: string;
  date: string;
  label: string;
}

/**
 * One turn of a professional's conversation about a patient. Each
 * professional has their own thread per patient; append-only.
 */
@Entity('patient_chat_messages')
@Index(['clinicId', 'patientId', 'userId', 'createdAt'])
export class PatientChatMessage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column()
  patientId: string;

  @Column()
  userId: string;

  @Column({ type: 'varchar', length: 10 })
  role: 'user' | 'assistant';

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  citations: ChatCitation[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
