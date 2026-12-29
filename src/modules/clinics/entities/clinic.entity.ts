import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('clinics')
export class Clinic {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ nullable: true })
  description: string;

  @Column()
  ownerUserId: string;

  @Column({ default: false })
  isPremium: boolean;

  @Column({ nullable: true })
  planId: string;

  @Column({ default: 1 })
  numberOfRooms: number;

  @Column({ default: 5 })
  numberOfProfessionals: number;

  @Column({ default: 50 })
  numberOfPatients: number;

  @Column({ nullable: true })
  phone: string;

  @Column({ nullable: true })
  email: string;

  @Column({ nullable: true })
  address: string;

  /** Close on national optional days (Carnaval, Corpus Christi). */
  @Column({ default: true })
  observesOptionalHolidays: boolean;

  /** IANA zone used to read working hours and holidays as wall-clock time. */
  @Column({ length: 64, default: 'America/Sao_Paulo' })
  timeZone: string;

  /**
   * The owner's consent to send record text (redacted) to the AI provider
   * configured in this installation. Off until the owner turns it on; when
   * and by whom is kept for the clinic's data processing records (LGPD).
   */
  @Column({ default: false })
  aiEnabled: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  aiEnabledAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  aiEnabledBy: string | null;

  @Column({ default: true })
  isActive: boolean;

  /** When the owner closed it; reopening is possible for 30 days after. */
  @Column({ type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  closedBy: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
