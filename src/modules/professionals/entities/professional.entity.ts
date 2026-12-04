import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('professionals')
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

  @Column({ nullable: true })
  workStartTime: string; // '08:00'

  @Column({ nullable: true })
  workEndTime: string; // '18:00'

  @Column({ type: 'simple-json', nullable: true })
  workSchedule: Record<string, { start: string; end: string }> | null; // per-day override, e.g. { monday: { start: '08:00', end: '12:00' } }

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
