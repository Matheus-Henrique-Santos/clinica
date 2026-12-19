import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { HolidayType } from '../domain/holiday';

/** Holiday types a clinic can register; national ones are computed. */
export const CLINIC_HOLIDAY_TYPES = [
  HolidayType.STATE,
  HolidayType.MUNICIPAL,
  HolidayType.CLOSURE,
] as const;
export type ClinicHolidayType = (typeof CLINIC_HOLIDAY_TYPES)[number];

/**
 * State/municipal holiday or a clinic closure. Dates are civil dates
 * (`date` columns come back as `YYYY-MM-DD` strings). A recurring entry is a
 * single day repeated every year on the same month/day (e.g. 9 de julho em SP).
 */
@Entity('clinic_holidays')
@Index(['clinicId', 'startDate'])
@Check('CHK_clinic_holidays_range', `"endDate" >= "startDate"`)
@Check(
  'CHK_clinic_holidays_recurring_single_day',
  `NOT "recurringYearly" OR "endDate" = "startDate"`,
)
export class ClinicHoliday {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clinicId: string;

  @Column({ length: 120 })
  name: string;

  @Column({ type: 'enum', enum: CLINIC_HOLIDAY_TYPES })
  type: ClinicHolidayType;

  @Column({ type: 'date' })
  startDate: string;

  @Column({ type: 'date' })
  endDate: string;

  @Column({ default: false })
  recurringYearly: boolean;

  @Column()
  createdByUserId: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
