import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * A package of sessions booked together (e.g. 10 sessions, Mon/Wed 09:00).
 * The rule is kept for display and for rescheduling the remaining sessions;
 * each session is an ordinary appointment pointing here via `seriesId`.
 */
@Entity('appointment_series')
@Check('CHK_appointment_series_sessions', '"sessions" BETWEEN 1 AND 60')
@Check('CHK_appointment_series_duration', '"durationMinutes" BETWEEN 5 AND 480')
@Check(
  'CHK_appointment_series_weekdays',
  'cardinality("weekdays") BETWEEN 1 AND 7 AND "weekdays" <@ ARRAY[0,1,2,3,4,5,6]::smallint[]',
)
@Index(['clinicId', 'patientId'])
export class AppointmentSeries {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column()
  professionalId: string;

  @Column({ type: 'varchar', nullable: true })
  patientId: string | null;

  @Column({ type: 'uuid', nullable: true })
  appointmentTypeId: string | null;

  /** Weekdays with a session, 0 = Sunday. */
  @Column({ type: 'smallint', array: true })
  weekdays: number[];

  /** Local start time, HH:MM in the clinic's time zone. */
  @Column({ type: 'varchar', length: 5 })
  startTime: string;

  @Column({ type: 'int' })
  durationMinutes: number;

  @Column({ type: 'int' })
  sessions: number;

  @Column({ type: 'date' })
  startDate: string;

  @Column({ type: 'varchar', nullable: true })
  notes: string | null;

  @Column({ type: 'varchar', nullable: true })
  createdBy: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
