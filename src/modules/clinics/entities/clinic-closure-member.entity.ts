import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Clinic } from './clinic.entity';
import { UserRole } from '../../auth/entities/user.entity';

/**
 * Someone who was in the clinic when it closed, and as what: what reopening
 * gives back. Gone once the clinic reopens.
 */
@Entity('clinic_closure_members')
@Unique('UQ_clinic_closure_members_member', ['clinicId', 'userId'])
export class ClinicClosureMember {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  clinicId: string;

  @ManyToOne(() => Clinic, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'clinicId',
    foreignKeyConstraintName: 'FK_clinic_closure_members_clinic',
  })
  clinic?: Clinic;

  @Index('IDX_clinic_closure_members_user')
  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'enum', enum: UserRole, enumName: 'users_role_enum' })
  role: UserRole;

  /** The professional profile that was active, switched back on with the access. */
  @Column({ type: 'uuid', nullable: true })
  professionalId: string | null;
}
