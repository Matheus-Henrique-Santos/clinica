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

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
