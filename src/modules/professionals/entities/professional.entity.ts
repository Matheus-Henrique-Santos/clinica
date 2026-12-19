import {
  Check,
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('professionals')
@Check(
  'CHK_professionals_max_concurrent',
  `"maxConcurrentAppointments" BETWEEN 1 AND 20`,
)
export class Professional {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  userId: string;

  @Column()
  clinicId: string;

  @Column()
  firstName: string;

  @Column()
  lastName: string;

  @Column({ nullable: true })
  email: string;

  @Column()
  specialty: string;

  @Column({ nullable: true })
  licenseNumber: string;

  @Column({ nullable: true })
  phone: string;

  @Column({ nullable: true })
  crp: string; // Conselho Regional de Psicologia

  @Column('simple-array', { nullable: true })
  workDays: string[]; // ['monday', 'tuesday', ...]

  @Column({ type: 'varchar', nullable: true })
  workStartTime: string | null; // '08:00'

  @Column({ type: 'varchar', nullable: true })
  workEndTime: string | null; // '18:00'

  @Column({ type: 'simple-json', nullable: true })
  workSchedule: Record<string, { start: string; end: string }> | null; // per-day override, e.g. { monday: { start: '08:00', end: '12:00' } }

  /**
   * Appointments this professional can run at the same time (e.g. 3 patients
   * in a Pilates class). 1 = no overlap.
   */
  @Column({ type: 'int', default: 1 })
  maxConcurrentAppointments: number;

  /** The professional's resource in the shared agenda service, if used. */
  @Column({ type: 'varchar', length: 100, nullable: true })
  agendaResourceId: string | null;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
