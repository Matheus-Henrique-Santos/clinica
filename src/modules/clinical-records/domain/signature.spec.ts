import {
  contentHash,
  isVisibleTo,
  missingForSignature,
  RecordStatus,
  refuseWrite,
} from './signature';

describe('clinical record signature rules', () => {
  const fields = ['subjective', 'objective', 'painLevel'] as const;

  describe('missingForSignature', () => {
    it('lists blank and whitespace-only fields in order', () => {
      expect(
        missingForSignature(
          { subjective: '   ', objective: 'Flexão 90°', painLevel: null },
          fields,
        ),
      ).toEqual(['subjective', 'painLevel']);
    });

    it('accepts zero as a filled numeric value', () => {
      expect(
        missingForSignature(
          { subjective: 'Sem dor', objective: 'ADM completa', painLevel: 0 },
          fields,
        ),
      ).toEqual([]);
    });
  });

  describe('contentHash', () => {
    const record = { subjective: 'Dor lombar', objective: 'Teste +' };

    it('is stable for the same content', () => {
      expect(contentHash(record, fields)).toBe(contentHash(record, fields));
      expect(contentHash(record, fields)).toMatch(/^[0-9a-f]{64}$/);
    });

    it('changes when any signed field changes', () => {
      expect(contentHash({ ...record, objective: 'Teste -' }, fields)).not.toBe(
        contentHash(record, fields),
      );
    });

    it('treats empty, blank and missing values alike', () => {
      expect(contentHash({ ...record, painLevel: undefined }, fields)).toBe(
        contentHash({ ...record, painLevel: null }, fields),
      );
      expect(contentHash({ subjective: '', objective: 'x' }, fields)).toBe(
        contentHash({ objective: 'x' }, fields),
      );
    });

    it('does not let a value slide into the next field', () => {
      expect(
        contentHash({ subjective: 'ab', objective: 'c' }, fields),
      ).not.toBe(contentHash({ subjective: 'a', objective: 'bc' }, fields));
    });
  });

  describe('refuseWrite', () => {
    const draft = { status: RecordStatus.DRAFT, authorUserId: 'ana' };
    const signed = { status: RecordStatus.SIGNED, authorUserId: 'ana' };

    it('lets only the author edit a draft', () => {
      expect(refuseWrite(draft, 'ana', 'edit')).toBeNull();
      expect(refuseWrite(draft, 'bia', 'edit')).toBe('not_author');
    });

    it('freezes a signed record, even for its author', () => {
      expect(refuseWrite(signed, 'ana', 'edit')).toBe('frozen');
    });

    it('takes addenda from any professional, only once signed', () => {
      expect(refuseWrite(signed, 'bia', 'addendum')).toBeNull();
      expect(refuseWrite(draft, 'ana', 'addendum')).toBe('not_signed');
    });

    it('freezes legacy records but takes addenda on them', () => {
      const legacy = {
        status: RecordStatus.DRAFT,
        authorUserId: 'ana',
        legacy: true,
      };
      expect(refuseWrite(legacy, 'ana', 'edit')).toBe('frozen');
      expect(refuseWrite(legacy, 'bia', 'addendum')).toBeNull();
      expect(isVisibleTo(legacy, 'bia')).toBe(true);
    });

    it('treats drafts without author as nobody’s draft', () => {
      expect(
        refuseWrite(
          { status: RecordStatus.DRAFT, authorUserId: null },
          'ana',
          'edit',
        ),
      ).toBe('not_author');
    });
  });

  describe('isVisibleTo', () => {
    it('hides drafts from everyone but the author', () => {
      const draft = { status: RecordStatus.DRAFT, authorUserId: 'ana' };
      expect(isVisibleTo(draft, 'ana')).toBe(true);
      expect(isVisibleTo(draft, 'bia')).toBe(false);
      expect(
        isVisibleTo(
          { status: RecordStatus.SIGNED, authorUserId: 'ana' },
          'bia',
        ),
      ).toBe(true);
    });
  });
});
