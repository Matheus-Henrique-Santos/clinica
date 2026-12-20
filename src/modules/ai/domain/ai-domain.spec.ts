import { extractJson } from './json-answer';
import { isCpf, Redactor } from './redaction';

describe('Redactor', () => {
  const round = (redactor: Redactor, text: string) =>
    redactor.restore(redactor.redact(text));

  it('hides the patient name in any case or accent and direct identifiers', () => {
    const redactor = new Redactor({
      firstName: 'João',
      lastName: 'Araújo Lima',
    });
    const text =
      'João Araújo Lima relata melhora; JOAO refere dor. Contato (11) 98888-7777, joao@mail.com, CPF 529.982.247-25.';
    const sent = redactor.redact(text);

    expect(sent).toBe(
      '[PACIENTE_1] relata melhora; [PACIENTE_2] refere dor. Contato [TELEFONE_1], [EMAIL_1], CPF [CPF_1].',
    );
    expect(sent).not.toMatch(/jo[aã]o|ara[uú]jo|98888|529/i);
    expect(redactor.restore(sent)).toBe(text);
  });

  it('keeps positions right after emoji and other astral characters', () => {
    const redactor = new Redactor({ firstName: 'Maria', lastName: 'Souza' });
    const text = '👍👍👍👍👍👍 Paciente Maria Souza, CPF 529.982.247-25 𝔁';
    const sent = redactor.redact(text);

    expect(sent).toBe('👍👍👍👍👍👍 Paciente [PACIENTE_1], CPF [CPF_1] 𝔁');
    expect(redactor.restore(sent)).toBe(text);
  });

  it('hides a short first name together with the surname, not alone', () => {
    const redactor = new Redactor({ firstName: 'Lu', lastName: 'Andrade' });
    expect(redactor.redact('Lu Andrade relata melhora; lu de lua.')).toBe(
      '[PACIENTE_1] relata melhora; lu de lua.',
    );
  });

  it('hides the birth date in the usual short forms and landlines', () => {
    const redactor = new Redactor({
      firstName: 'Ana',
      dateOfBirth: '1980-03-05',
    });
    const sent = redactor.redact(
      'Nasc. 5/3/1980, 05/03/80, 05.03.1980; tel. 11 3456-7890; 15/3/1980 não; 1200-1500 g.',
    );
    expect(sent).toBe(
      'Nasc. [NASCIMENTO_1], [NASCIMENTO_2], [NASCIMENTO_3]; tel. [TELEFONE_1]; 15/3/1980 não; 1200-1500 g.',
    );
  });

  it('matches decomposed (NFD) text and names stored without accents', () => {
    const redactor = new Redactor({ firstName: 'Jose', lastName: 'Conceicao' });
    expect(redactor.redact('José Conceição chegou'.normalize('NFD'))).toBe(
      '[PACIENTE_1] chegou',
    );
  });

  it('never treats surname words or particles alone as the name', () => {
    const redactor = new Redactor({
      firstName: 'Maria',
      lastName: 'das Dores Dias',
    });
    const text =
      'Maria das Dores relata dores lombares há 3 dias, alongamento das costas.';
    expect(redactor.redact(text)).toBe(
      '[PACIENTE_1] relata dores lombares há 3 dias, alongamento das costas.',
    );
    expect(round(redactor, text)).toBe(text);
  });

  it('keeps clinical numbers, years and ranges intact', () => {
    const redactor = new Redactor({ firstName: 'Ana' });
    const text =
      'Flexão 70°, EVA 6/10, 3x30s, tratamento 2023-2024, carga 1200-1500 g, passos 12345678, medida 12345678901. Banana.';
    expect(redactor.redact(text)).toBe(text);
  });

  it('hides values from the patient registration and the emergency contact', () => {
    const redactor = new Redactor({
      firstName: 'Ana',
      lastName: 'Reis',
      rg: '12.345.678-9',
      address: 'Rua das Flores, 100',
      dateOfBirth: '1980-05-17',
      emergencyContact: 'Pedro Reis',
    });
    expect(
      redactor.redact(
        'Mora na Rua das Flores, 100; RG 12.345.678-9; nasc. 17/05/1980; acompanhada por Pedro.',
      ),
    ).toBe(
      'Mora na [ENDERECO_1]; RG [RG_1]; nasc. [NASCIMENTO_1]; acompanhada por [CONTATO_1].',
    );
  });

  it('checks CPF digits', () => {
    expect(isCpf('529.982.247-25')).toBe(true);
    expect(isCpf('123.456.789-00')).toBe(false);
    expect(isCpf('111.111.111-11')).toBe(false);
  });
});

describe('extractJson', () => {
  it('reads JSON wrapped in prose or code fences', () => {
    expect(
      extractJson('Claro! ```json\n{"fields": {"plan": "a {b}"}}\n``` pronto'),
    ).toEqual({ fields: { plan: 'a {b}' } });
  });

  it('skips braces in prose before the JSON', () => {
    expect(extractJson('Formato {campos}: {"suggestions": ["x"]}')).toEqual({
      suggestions: ['x'],
    });
  });

  it('returns null for missing, broken or non-object JSON', () => {
    expect(extractJson('sem json')).toBeNull();
    expect(extractJson('{"a": ')).toBeNull();
    expect(extractJson('[1, 2]')).toBeNull();
  });
});
