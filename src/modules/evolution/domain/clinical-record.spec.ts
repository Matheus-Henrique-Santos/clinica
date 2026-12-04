import { contentHash, isBlank, SOAP_FIELDS } from './clinical-record';

const subject = {
  patientId: 'pat-1',
  professionalId: 'pro-1',
  signedByUserId: 'user-1',
};
const note = {
  subjective: 'Dor 6/10',
  objective: 'ADM reduzida',
  assessment: null,
  plan: 'Cinesioterapia',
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

  it('changes the hash when content, patient or signer changes', () => {
    const base = contentHash(SOAP_FIELDS, note, subject);
    expect(
      contentHash(SOAP_FIELDS, { ...note, plan: 'Outra' }, subject),
    ).not.toBe(base);
    expect(
      contentHash(SOAP_FIELDS, note, { ...subject, patientId: 'pat-2' }),
    ).not.toBe(base);
    expect(
      contentHash(SOAP_FIELDS, note, { ...subject, signedByUserId: 'u-2' }),
    ).not.toBe(base);
    // Empty and missing are the same (both stored as null).
    expect(
      contentHash(SOAP_FIELDS, { ...note, assessment: undefined }, subject),
    ).toBe(base);
  });

  it('treats whitespace-only fields as blank', () => {
    expect(isBlank({ subjective: '  ', plan: null }, SOAP_FIELDS)).toBe(true);
    expect(isBlank({ plan: 'x' }, SOAP_FIELDS)).toBe(false);
  });
});
