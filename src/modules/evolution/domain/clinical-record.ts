import { createHash } from 'node:crypto';

export enum RecordStatus {
  DRAFT = 'draft',
  /** Signed records never change again; corrections go in addenda. */
  SIGNED = 'signed',
}

export enum RecordType {
  EVOLUTION = 'evolution',
  ASSESSMENT = 'assessment',
}

/** SOAP note of one session. */
export const SOAP_FIELDS = [
  'subjective',
  'objective',
  'assessment',
  'plan',
] as const;

/** Anamnesis + physical-therapy evaluation. */
export const ASSESSMENT_FIELDS = [
  'chiefComplaint',
  'historyOfPresentIllness',
  'pastHistory',
  'medications',
  'allergies',
  'physicalExam',
  'functionalTests',
  'physioDiagnosis',
  'goals',
] as const;

export type RecordContent = Record<string, string | null | undefined>;

/** Whether every clinical field is empty (nothing worth signing). */
export function isBlank(content: RecordContent, fields: readonly string[]) {
  return fields.every((f) => !content[f]?.trim());
}

/**
 * SHA-256 over the clinical content and who/what it refers to, with keys in
 * a fixed order. Stored when a record is signed so any later change to the
 * row (outside the API) is detectable.
 */
export function contentHash(
  fields: readonly string[],
  content: RecordContent,
  subject: {
    patientId: string;
    professionalId: string;
    signedByUserId: string;
  },
): string {
  const canonical = JSON.stringify([
    subject.patientId,
    subject.professionalId,
    subject.signedByUserId,
    ...fields.map((f) => [f, content[f] ?? null]),
  ]);
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}
