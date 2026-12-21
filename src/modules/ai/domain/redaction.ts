/**
 * Data minimisation before text leaves the server. Identifiers are swapped
 * for numbered placeholders ([PACIENTE_1], [CPF_1], …) and every placeholder
 * is restored to the exact original text in the answer, so the clinician
 * gets back what was written, never a placeholder or a shortened name.
 */

export interface RedactionSubject {
  firstName: string;
  lastName?: string | null;
  cpf?: string | null;
  rg?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  zipCode?: string | null;
  healthInsuranceNumber?: string | null;
  dateOfBirth?: string | Date | null;
  emergencyContact?: string | null;
  emergencyPhone?: string | null;
}

/** Name particles never matched on their own. */
const PARTICLES = new Set(['da', 'das', 'de', 'do', 'dos', 'e']);

/**
 * Lower-case, accent-free and with the same length as the input in UTF-16
 * code units, so a match index in the folded text is the same index in the
 * original. Emoji and other astral characters (two code units) are copied
 * as they are; a lower-case form longer than one unit ("İ") keeps only its
 * first unit.
 */
function fold(text: string): string {
  let out = '';
  for (const ch of text) {
    if (ch.length !== 1) {
      out += ch;
      continue;
    }
    const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    out += (base[0] ?? ch).toLowerCase()[0] ?? ch;
  }
  return out;
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Valid CPF check digits (avoids eating any 11-digit measurement). */
export function isCpf(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  const check = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(digits[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return check(9) === Number(digits[9]) && check(10) === Number(digits[10]);
}

interface Rule {
  label: string;
  pattern: RegExp;
  accept?: (match: string) => boolean;
}

const GENERIC_RULES: Rule[] = [
  { label: 'EMAIL', pattern: /[\w.+-]+@[\w-]+\.[\w.-]+/g },
  {
    label: 'CPF',
    pattern: /(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/g,
    accept: isCpf,
  },
  // Cartão Nacional de Saúde: 15 digits, usually grouped 3-4-4-4.
  { label: 'CNS', pattern: /(?<!\d)[1-9]\d{2}\s?\d{4}\s?\d{4}\s?\d{4}(?!\d)/g },
  // Phones need phone shape: +55, (DD), a mobile 9XXXX-XXXX or a landline
  // "DD 3XXX-XXXX" (area code, space and hyphen). Plain ranges such as
  // 2023-2024 or 1200-1500 g are left alone.
  {
    label: 'TELEFONE',
    pattern:
      /(?:\+55\s?)?(?:\(\d{2}\)\s?|\b\d{2}\s)?(?<!\d)9\d{4}-?\d{4}(?!\d)|\(\d{2}\)\s?\d{4}-?\d{4}(?!\d)|\+55\s?\d{2}\s?\d{4,5}-?\d{4}(?!\d)|(?<!\d)\d{2}\s[2-5]\d{3}-\d{4}(?!\d)/g,
  },
];

export class Redactor {
  private readonly rules: Rule[];
  private readonly originals = new Map<string, string>();
  private readonly counters = new Map<string, number>();
  private readonly byValue = new Map<string, string>();

  constructor(subject: RedactionSubject) {
    // Identifiers first: an e-mail or address may contain the name.
    this.rules = [
      ...exactRules(subject),
      ...GENERIC_RULES,
      ...nameRules(subject),
    ];
  }

  redact(input: string): string {
    let text = input.normalize('NFC');
    for (const rule of this.rules) {
      const folded = fold(text);
      const spans: Array<[number, number, string]> = [];
      for (const m of folded.matchAll(rule.pattern)) {
        const start = m.index;
        const original = text.slice(start, start + m[0].length);
        if (!rule.accept || rule.accept(original)) {
          // Numbered in reading order.
          spans.push([
            start,
            start + m[0].length,
            this.token(rule.label, original),
          ]);
        }
      }
      // Replace right to left so earlier positions stay valid.
      for (const [start, end, token] of spans.reverse()) {
        text = text.slice(0, start) + token + text.slice(end);
      }
    }
    return text;
  }

  /** Puts every placeholder back exactly as it was written. */
  restore(text: string): string {
    return text.replace(
      /\[([A-Z]+)_(\d+)\]/g,
      (whole: string) => this.originals.get(whole) ?? whole,
    );
  }

  private token(label: string, original: string): string {
    const key = `${label}:${original}`;
    const existing = this.byValue.get(key);
    if (existing) return existing;
    const n = (this.counters.get(label) ?? 0) + 1;
    this.counters.set(label, n);
    const token = `[${label}_${n}]`;
    this.originals.set(token, original);
    this.byValue.set(key, token);
    return token;
  }
}

/**
 * The patient's (and emergency contact's) name: the full name and every
 * prefix of it starting at the first name ("Maria", "Maria das Dores"),
 * plus first + last name. Surnames alone are not matched: "Dias", "Dores"
 * or "Costa" are also ordinary words in clinical text.
 */
function nameRules(subject: RedactionSubject): Rule[] {
  const people: Array<[string, string]> = [
    ['PACIENTE', `${subject.firstName} ${subject.lastName ?? ''}`],
  ];
  if (subject.emergencyContact) {
    people.push(['CONTATO', subject.emergencyContact]);
  }
  return people.flatMap(([label, fullName]) => {
    const parts = fold(fullName).split(/\s+/).filter(Boolean);
    if (parts.length === 0) return [];
    // A first name of one or two letters ("Lu", "Ed") is only matched
    // together with what follows it, never on its own.
    const shortFirst = parts[0].length < 3;
    if (shortFirst && parts.length === 1) return [];
    const variants = new Set<string>();
    for (let k = parts.length; k >= (shortFirst ? 2 : 1); k--) {
      if (k > 1 && PARTICLES.has(parts[k - 1])) continue;
      variants.add(parts.slice(0, k).join(' '));
    }
    const last = [...parts].reverse().find((p) => !PARTICLES.has(p));
    if (last && last !== parts[0]) variants.add(`${parts[0]} ${last}`);
    const alternatives = [...variants]
      .sort((a, b) => b.length - a.length)
      .map((v) => v.split(' ').map(escape).join('\\s+'));
    return [
      {
        label,
        pattern: new RegExp(
          `(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])`,
          'gu',
        ),
      },
    ];
  });
}

/** Exact values from the patient's own registration. */
function exactRules(subject: RedactionSubject): Rule[] {
  const values: Array<[string, string | null | undefined]> = [
    ['CPF', subject.cpf],
    ['RG', subject.rg],
    ['TELEFONE', subject.phone],
    ['TELEFONE', subject.emergencyPhone],
    ['EMAIL', subject.email],
    ['ENDERECO', subject.address],
    ['CEP', subject.zipCode],
    ['CARTEIRINHA', subject.healthInsuranceNumber],
  ];
  const birth = birthDates(subject.dateOfBirth);
  const rules: Rule[] = values
    .filter((v): v is [string, string] => !!v[1] && v[1].trim().length >= 4)
    .map(([label, value]) => ({
      label,
      pattern: new RegExp(escape(fold(value.trim())), 'g'),
    }));
  if (birth.length) {
    rules.push({
      label: 'NASCIMENTO',
      pattern: new RegExp(
        `(?<!\\d)(?:${birth.map(escape).join('|')})(?!\\d)`,
        'g',
      ),
    });
  }
  return rules;
}

function birthDates(value: string | Date | null | undefined): string[] {
  if (!value) return [];
  const iso =
    value instanceof Date
      ? value.toISOString().slice(0, 10)
      : value.slice(0, 10);
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return [];
  // 05/03/1980, 5/3/1980, 05/03/80, 5/3/80, 05.03.1980 and 05-03-1980.
  const days = [...new Set([d, String(Number(d))])];
  const months = [...new Set([m, String(Number(m))])];
  const dates = new Set<string>([iso]);
  for (const day of days)
    for (const month of months)
      for (const year of [y, y.slice(2)])
        for (const sep of ['/', '.', '-']) {
          dates.add(`${day}${sep}${month}${sep}${year}`);
        }
  // Longest first, so 05/03/1980 is not cut short at 05/03/19.
  return [...dates].sort((a, b) => b.length - a.length);
}
