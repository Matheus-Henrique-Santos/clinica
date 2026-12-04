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

/** What a signature binds besides the clinical text. */
export interface SignatureSubject {
  recordId: string;
  patientId: string;
  professionalId: string;
  signedByUserId: string;
  /** Appointment and date (evolution) or kind and date (assessment). */
  context: readonly string[];
}

/**
 * SHA-256 over the clinical content and everything that identifies the
 * record, with keys in a fixed order. Stored when a record is signed so a
 * later change to the row made outside the API (the trigger blocks the
 * rest) shows up as "altered". It detects tampering; it is not a legal
 * digital signature (ICP-Brasil) and anyone able to rewrite the row and
 * recompute it could forge it.
 */
export function contentHash(
  fields: readonly string[],
  content: RecordContent,
  subject: SignatureSubject,
): string {
  const canonical = JSON.stringify([
    subject.recordId,
    subject.patientId,
    subject.professionalId,
    subject.signedByUserId,
    ...subject.context,
    ...fields.map((f) => [f, content[f] ?? null]),
  ]);
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/** The fields a hash binds, for either kind of record. */
export interface HashableRecord {
  id: string;
  patientId: string;
  professionalId: string;
  appointmentId?: string;
  evolutionDate?: string;
  kind?: string;
  assessmentDate?: string;
}

export function fieldsOf(type: RecordType): readonly string[] {
  return type === RecordType.EVOLUTION ? SOAP_FIELDS : ASSESSMENT_FIELDS;
}

/**
 * Hash of a record as signed by `signedByUserId`. The signing time is
 * left out on purpose: it is stored as a zone-less timestamp, and the
 * trigger already protects it.
 */
export function recordHash(
  type: RecordType,
  record: HashableRecord,
  signedByUserId: string,
): string {
  const context =
    type === RecordType.EVOLUTION
      ? [record.appointmentId ?? '', record.evolutionDate ?? '']
      : [record.kind ?? '', record.assessmentDate ?? ''];
  return contentHash(fieldsOf(type), record as unknown as RecordContent, {
    recordId: record.id,
    patientId: record.patientId,
    professionalId: record.professionalId,
    signedByUserId,
    context,
  });
}

export type Integrity = 'ok' | 'altered' | 'unverified' | null;

/**
 * Re-checks a record: drafts have nothing to check (unless they carry a
 * hash, i.e. a signed row was flipped back to draft), records signed
 * before hashing existed are "unverified".
 */
export function integrityOf(
  type: RecordType,
  record: HashableRecord & {
    status: RecordStatus;
    signedByUserId: string | null;
    contentHash: string | null;
  },
): Integrity {
  if (record.status !== RecordStatus.SIGNED) {
    return record.contentHash ? 'altered' : null;
  }
  if (!record.signedByUserId || !record.contentHash) {
    return 'unverified';
  }
  return recordHash(type, record, record.signedByUserId) === record.contentHash
    ? 'ok'
    : 'altered';
}
