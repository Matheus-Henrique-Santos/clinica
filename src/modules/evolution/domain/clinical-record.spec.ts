import {
  contentHash,
  integrityOf,
  isBlank,
  recordHash,
  RecordStatus,
  RecordType,
  SOAP_FIELDS,
} from './clinical-record';

const subject = {
  recordId: 'ev-1',
  patientId: 'pat-1',
  professionalId: 'pro-1',
  signedByUserId: 'user-1',
  context: ['apt-1', '2027-03-01'],
};
const note = {
  subjective: 'Dor 6/10',
  objective: 'ADM reduzida',
  assessment: null,
  plan: 'Cinesioterapia',
};
const evolution = {
  id: 'ev-1',
  patientId: 'pat-1',
  professionalId: 'pro-1',
  appointmentId: 'apt-1',
  evolutionDate: '2027-03-01',
  ...note,
};

describe('clinical record', () => {
  it('hashes the same content to the same value regardless of key order', () => {
    const reordered = {
      plan: note.plan,
      assessment: null,
      objective: note.objective,
      subjective: note.subjective,
    };
    expect(contentHash(SOAP_FIELDS, reordered, subject)).toBe(
      contentHash(SOAP_FIELDS, note, subject),
    );
    expect(contentHash(SOAP_FIELDS, note, subject)).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each([
    ['content', { ...note, plan: 'Outra' }, subject],
    ['patient', note, { ...subject, patientId: 'pat-2' }],
    ['signer', note, { ...subject, signedByUserId: 'u-2' }],
    ['record id', note, { ...subject, recordId: 'ev-2' }],
    [
      'appointment or date',
      note,
      { ...subject, context: ['apt-1', '2027-03-02'] },
    ],
  ])('changes the hash when the %s changes', (_, content, changed) => {
    expect(contentHash(SOAP_FIELDS, content, changed)).not.toBe(
      contentHash(SOAP_FIELDS, note, subject),
    );
  });

  it('treats a missing field like an empty one', () => {
    expect(
      contentHash(SOAP_FIELDS, { ...note, assessment: undefined }, subject),
    ).toBe(contentHash(SOAP_FIELDS, note, subject));
  });

  it('treats whitespace-only fields as blank', () => {
    expect(isBlank({ subjective: '  ', plan: null }, SOAP_FIELDS)).toBe(true);
    expect(isBlank({ plan: 'x' }, SOAP_FIELDS)).toBe(false);
  });

  describe('integrityOf', () => {
    const signed = {
      ...evolution,
      status: RecordStatus.SIGNED,
      signedByUserId: 'user-1',
      contentHash: recordHash(RecordType.EVOLUTION, evolution, 'user-1'),
    };

    it('confirms an untouched signed record', () => {
      expect(integrityOf(RecordType.EVOLUTION, signed)).toBe('ok');
    });

    it('flags edited content, a moved date or a signed row turned back into a draft', () => {
      const edited = { ...signed, plan: 'adulterado' };
      expect(integrityOf(RecordType.EVOLUTION, edited)).toBe('altered');
      expect(
        integrityOf(RecordType.EVOLUTION, {
          ...signed,
          evolutionDate: '2027-02-01',
        }),
      ).toBe('altered');
      expect(
        integrityOf(RecordType.EVOLUTION, {
          ...signed,
          status: RecordStatus.DRAFT,
        }),
      ).toBe('altered');
    });

    it('marks records signed before hashing as unverified and drafts as unchecked', () => {
      expect(
        integrityOf(RecordType.EVOLUTION, {
          ...signed,
          signedByUserId: null,
          contentHash: null,
        }),
      ).toBe('unverified');
      expect(
        integrityOf(RecordType.EVOLUTION, {
          ...evolution,
          status: RecordStatus.DRAFT,
          signedByUserId: null,
          contentHash: null,
        }),
      ).toBeNull();
    });
  });
});
