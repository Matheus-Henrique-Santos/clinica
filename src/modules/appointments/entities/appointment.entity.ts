import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { decimalToNumber } from '../../../shared/database/decimal.transformer';

export enum AppointmentStatus {
  PENDING = 'pending',
  CONFIRMED = 'confirmed',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
  NO_SHOW = 'no_show',
  NO_SHOW_WITHOUT_WARNING = 'no_show_without_warning',
  RESCHEDULED = 'rescheduled',
}

@Entity('appointments')
@Index(['clinicId', 'professionalId', 'startTime'])
@Index(['clinicId', 'patientId'])
@Index(['clinicId', 'startTime'])
export class Appointment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column({ nullable: true })
  patientId: string;

  @Column()
  professionalId: string;

  @Column({ nullable: true })
  roomId: string;

  @Column({ type: 'uuid', nullable: true })
  appointmentTypeId: string | null;

  @Column({ type: 'timestamp' })
  startTime: Date;

  @Column({ type: 'timestamp' })
  endTime: Date;

  @Column({
    type: 'enum',
    enum: AppointmentStatus,
    default: AppointmentStatus.PENDING,
  })
  status: AppointmentStatus;

  @Column({ nullable: true })
  notes: string;

  @Column({ nullable: true })
  diagnosis: string;

  @Column({ nullable: true })
  treatment: string;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: decimalToNumber,
  })
  value: number | null;

  @Column({ nullable: true })
  healthInsuranceCode: string;

  /** Package this session belongs to, if booked as part of one. */
  @Index()
  @Column({ type: 'uuid', nullable: true })
  seriesId: string | null;

  /** This appointment's booking in the shared agenda service, if used. */
  @Index('IDX_b7ab9ba23368de415c4467fd57', {
    unique: true,
    where: '"agendaBookingId" IS NOT NULL',
  })
  @Column({ type: 'varchar', length: 100, nullable: true })
  agendaBookingId: string | null;

  /** Start time the patient was last reminded of; an appointment moved since gets a new reminder. */
  @Column({ type: 'timestamp', nullable: true })
  remindedStartTime: Date | null;

  /** When done or no-show was marked, and by whom: the undo window starts here. */
  @Column({ type: 'timestamptz', nullable: true })
  outcomeAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  outcomeBy: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
