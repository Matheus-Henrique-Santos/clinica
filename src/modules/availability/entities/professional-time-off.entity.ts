import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Period in which a professional takes no appointments: vacation, a course,
 * a medical leave or a one-off afternoon off. Stored as instants, like the
 * appointments it competes with.
 */
@Entity('professional_time_off')
@Index(['clinicId', 'professionalId', 'startsAt'])
@Check('CHK_professional_time_off_range', `"endsAt" > "startsAt"`)
export class ProfessionalTimeOff {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column()
  professionalId: string;

  @Column({ type: 'timestamp' })
  startsAt: Date;

  @Column({ type: 'timestamp' })
  endsAt: Date;

  @Column({ length: 120 })
  reason: string;

  @Column()
  createdByUserId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
