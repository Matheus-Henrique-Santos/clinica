import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * One AI call: who, which feature, tokens, cost and latency. Holds no
 * prompt or answer text, so the log itself carries no health data.
 */
@Entity('ai_usage')
@Index(['clinicId', 'createdAt'])
export class AiUsage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column()
  userId: string;

  @Column({ type: 'varchar', length: 40 })
  feature: string;

  @Column({ type: 'varchar', length: 20 })
  provider: string;

  @Column({ type: 'varchar', length: 80, nullable: true })
  model: string | null;

  @Column({ type: 'int', default: 0 })
  inputTokens: number;

  @Column({ type: 'int', default: 0 })
  outputTokens: number;

  /** Estimated cost in millionths of a US dollar (0 when unpriced). */
  @Column({ type: 'bigint', default: 0 })
  costMicros: string;

  @Column({ type: 'int' })
  latencyMs: number;

  @Column()
  success: boolean;

  @Column({ type: 'varchar', length: 120, nullable: true })
  error: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
