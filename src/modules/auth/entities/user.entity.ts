import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export enum UserRole {
  ADMIN = 'admin',
  CLINIC_OWNER = 'clinic_owner',
  PROFESSIONAL = 'professional',
  RECEPTIONIST = 'receptionist',
  PATIENT = 'patient',
}

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  email: string;

  /**
   * Optional login name (e.g. the local development user). Unique without
   * regard to case through the index on lower("username").
   */
  @Index('IDX_users_username_lower', { synchronize: false })
  @Column({ type: 'varchar', length: 50, nullable: true })
  username: string | null;

  @Column()
  password: string;

  /** Sessions opened before this moment no longer count. */
  @Column({ type: 'timestamptz', nullable: true })
  passwordChangedAt: Date | null;

  /** Password handed out by the owner, who knows it: it only opens the change of password. */
  @Column({ default: false })
  mustChangePassword: boolean;

  @Column()
  firstName: string;

  @Column()
  lastName: string;

  @Column({
    type: 'enum',
    enum: UserRole,
    default: UserRole.PATIENT,
  })
  role: UserRole;

  @Column({ nullable: true })
  clinicId: string;

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
