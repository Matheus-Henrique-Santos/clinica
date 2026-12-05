import { extractJson } from './json-answer';
import { PATIENT_TOKEN, Redactor } from './redaction';

describe('Redactor', () => {
  const redactor = new Redactor({ firstName: 'João', lastName: 'Araújo Lima' });

  it('removes the patient name in any form and direct identifiers', () => {
    const text =
      'João Araújo Lima relata melhora; joao refere dor. Contato (11) 98888-7777, joao@mail.com, CPF 123.456.789-09, CNS 898 0012 3456 7890.';
    const redacted = redactor.redact(text);

    expect(redacted).toBe(
      `${PATIENT_TOKEN} relata melhora; ${PATIENT_TOKEN} refere dor. Contato [TELEFONE], [EMAIL], CPF [CPF], CNS [CNS].`,
    );
    expect(redacted).not.toMatch(/Jo[aã]o|Ara[uú]jo|Lima|98888|789/i);
  });

  it('keeps clinical numbers and words that only contain the name', () => {
    expect(redactor.redact('Flexão 70°, EVA 6/10, 3x30s. Limão no chá.')).toBe(
      'Flexão 70°, EVA 6/10, 3x30s. Limão no chá.',
    );
  });

  it('restores the placeholder with the first name only', () => {
    expect(redactor.restore(`${PATIENT_TOKEN} tolerou bem.`)).toBe(
      'João tolerou bem.',
    );
  });
});

describe('extractJson', () => {
  it('reads JSON wrapped in prose or code fences', () => {
    expect(
      extractJson('Claro! ```json\n{"fields": {"plan": "a {b}"}}\n``` pronto'),
    ).toEqual({ fields: { plan: 'a {b}' } });
  });

  it('returns null for missing, broken or non-object JSON', () => {
    expect(extractJson('sem json')).toBeNull();
    expect(extractJson('{"a": ')).toBeNull();
    expect(extractJson('[1, 2]')).toBeNull();
  });
});
