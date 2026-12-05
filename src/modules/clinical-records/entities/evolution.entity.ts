import { Check, Column, Entity, Index, OneToMany } from 'typeorm';
import type { CalendarDate } from '../../holidays/domain/calendar-date';
import { ClinicalAddendum } from './clinical-addendum.entity';
import { SignableRecord } from './signable-record';

/**
 * Fields covered by the signature hash, in canonical order (who wrote and
 * who signed are part of what is attested).
 */
export const EVOLUTION_CONTENT_FIELDS = [
  'authorUserId',
  'signedByUserId',
  'appointmentId',
  'patientId',
  'professionalId',
  'evolutionDate',
  'subjective',
  'objective',
  'assessment',
  'plan',
  'painLevel',
  'notes',
] as const;

/** A session note cannot be signed while any SOAP section is blank. */
export const EVOLUTION_REQUIRED_TO_SIGN = [
  'subjective',
  'objective',
  'assessment',
  'plan',
] as const;

/** Session note in SOAP format, one per appointment. */
@Entity('evolutions')
@Index('idx_clinic_patient', ['clinicId', 'patientId'])
@Index('idx_clinic_date', ['clinicId', 'evolutionDate'])
@Index('UQ_evolutions_active_appointment', ['appointmentId'], {
  unique: true,
  where: '"isActive" AND NOT "legacy"',
})
@Check('CHK_evolutions_pain_level', '"painLevel" BETWEEN 0 AND 10')
@Check(
  'CHK_evolutions_signature',
  `"status" <> 'signed' OR ("signedAt" IS NOT NULL AND "signedByUserId" IS NOT NULL AND "contentHash" IS NOT NULL)`,
)
export class Evolution extends SignableRecord {
  @Column()
  appointmentId: string;

  @Column({ type: 'date' })
  evolutionDate: CalendarDate;

  /** S — what the patient reports. */
  @Column({ type: 'text', nullable: true })
  subjective: string | null;

  /** O — findings, measurements and tests. */
  @Column({ type: 'text', nullable: true })
  objective: string | null;

  /** A — clinical reasoning and response to treatment. */
  @Column({ type: 'text', nullable: true })
  assessment: string | null;

  /** P — conduct for this session and the next ones. */
  @Column({ type: 'text', nullable: true })
  plan: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @OneToMany(() => ClinicalAddendum, (addendum) => addendum.evolution)
  addenda?: ClinicalAddendum[];
}
