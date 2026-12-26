import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { AppointmentStatus } from './appointment.entity';

/**
 * Who moved a session from one status to another and when, written in the
 * same transaction as the change. Append-only (database trigger): an undone
 * outcome is a new row, never an edit of the one it reverts.
 */
@Entity('appointment_status_changes')
@Index(['clinicId', 'appointmentId', 'createdAt'])
export class AppointmentStatusChange {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column({ type: 'uuid' })
  appointmentId: string;

  @Column({
    type: 'enum',
    enum: AppointmentStatus,
    enumName: 'appointments_status_enum',
  })
  fromStatus: AppointmentStatus;

  @Column({
    type: 'enum',
    enum: AppointmentStatus,
    enumName: 'appointments_status_enum',
  })
  toStatus: AppointmentStatus;

  /** True when the row reverts a done/no-show marked by mistake. */
  @Column({ default: false })
  undo: boolean;

  /** Null when the shared agenda cancelled the session on its own. */
  @Column({ type: 'uuid', nullable: true })
  userId: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
