import { createHash } from 'node:crypto';

/**
 * Rules shared by every signable clinical record (assessments and SOAP
 * evolutions). Kept free of Nest/TypeORM so they can be unit tested and
 * reused by both services.
 */

export enum RecordStatus {
  DRAFT = 'draft',
  SIGNED = 'signed',
}

export type ContentValue = string | number | null | undefined;

function valueOf(record: object, field: string): ContentValue {
  return (record as Record<string, ContentValue>)[field];
}

/** True when the value carries text a reader can act on. */
export function isFilled(value: ContentValue): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  return typeof value === 'number' || value.trim().length > 0;
}

/** Fields from `required` that are still blank, in declaration order. */
export function missingForSignature<F extends string>(
  record: object,
  required: readonly F[],
): F[] {
  return required.filter((field) => !isFilled(valueOf(record, field)));
}

/**
 * SHA-256 over the signed fields, in a fixed order and with blank values
 * normalised, so the same content always yields the same hash. Stored at
 * signing time and recomputed on read to detect tampering at the database.
 */
export function contentHash(record: object, fields: readonly string[]): string {
  const canonical = fields.map((field) => {
    const value = valueOf(record, field);
    return [field, isFilled(value) ? value : null];
  });
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export type WriteRefusal = 'not_author' | 'frozen' | 'not_signed' | null;

export interface SignableSnapshot {
  status: RecordStatus;
  authorUserId: string | null;
  /**
   * Written before signatures existed (imported by the ClinicalRecords
   * migration): shared and read-only like a signed record, but never
   * reported as signed by anyone.
   */
  legacy?: boolean;
}

/** Signed or legacy: content is final and only takes addenda. */
export function isFinal(record: SignableSnapshot): boolean {
  return record.status === RecordStatus.SIGNED || !!record.legacy;
}

/**
 * Who may change a record and when:
 * - edit, sign or discard: only the author, and only while it is a draft;
 * - addendum: any professional of the clinic, only after it is signed
 *   (a draft is corrected by editing it).
 */
export function refuseWrite(
  record: SignableSnapshot,
  userId: string,
  intent: 'edit' | 'addendum',
): WriteRefusal {
  if (intent === 'addendum') {
    return isFinal(record) ? null : 'not_signed';
  }
  if (isFinal(record)) {
    return 'frozen';
  }
  return record.authorUserId === userId ? null : 'not_author';
}

/** Drafts are private to their author; final records are shared. */
export function isVisibleTo(record: SignableSnapshot, userId: string): boolean {
  return isFinal(record) || record.authorUserId === userId;
}
