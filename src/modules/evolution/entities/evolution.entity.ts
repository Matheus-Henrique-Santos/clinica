import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('evolutions')
@Index('idx_clinic_patient', ['clinicId', 'patientId'])
@Index('idx_clinic_appointment', ['clinicId', 'appointmentId'])
@Index('idx_clinic_date', ['clinicId', 'evolutionDate'])
export class Evolution {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column()
  appointmentId: string;

  @Column()
  patientId: string;

  @Column()
  professionalId: string;

  @Column({ type: 'date' })
  evolutionDate: Date;

  @Column({ type: 'text', nullable: true })
  findings: string;

  @Column({ type: 'text', nullable: true })
  diagnosis: string;

  @Column({ type: 'text', nullable: true })
  treatment: string;

  @Column({ type: 'text', nullable: true })
  notes: string;

  @Column({ type: 'simple-array', nullable: true })
  attachments: string[];

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
