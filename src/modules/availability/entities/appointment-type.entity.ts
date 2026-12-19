import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalToNumber } from '../../../shared/database/decimal.transformer';

export const MIN_DURATION_MINUTES = 5;
export const MAX_DURATION_MINUTES = 480;

/**
 * Kind of session the clinic offers (avaliação, sessão de fisioterapia,
 * RPG…). Its duration fills in the end of an appointment and sizes the
 * slots returned by the availability search.
 */
@Entity('appointment_types')
@Index(['clinicId', 'name'], { unique: true })
@Check(
  'CHK_appointment_types_duration',
  `"durationMinutes" BETWEEN ${MIN_DURATION_MINUTES} AND ${MAX_DURATION_MINUTES} AND "durationMinutes" % 5 = 0`,
)
export class AppointmentType {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column({ length: 80 })
  name: string;

  @Column({ type: 'int' })
  durationMinutes: number;

  /** Suggested price of the session, in reais; each appointment keeps its own. */
  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: decimalToNumber,
  })
  defaultPrice: number | null;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
