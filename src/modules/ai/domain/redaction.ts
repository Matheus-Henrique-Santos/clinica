/**
 * Data minimisation before text leaves the server: the patient's name and
 * direct identifiers are swapped for placeholders. The answer is restored
 * with the first name only, so the clinician reads natural text.
 */
export const PATIENT_TOKEN = '[PACIENTE]';

const PATTERNS: Array<[RegExp, string]> = [
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[EMAIL]'],
  // CPF with or without punctuation.
  [/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[CPF]'],
  // Cartão Nacional de Saúde (15 digits).
  [/\b\d{3}\s?\d{4}\s?\d{4}\s?\d{4}\b/g, '[CNS]'],
  // Brazilian phones: (11) 98888-7777, 11988887777, 8888-7777.
  [/(?:\(?\b\d{2}\)?\s?)?\b9?\d{4}-?\d{4}\b/g, '[TELEFONE]'],
];

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export class Redactor {
  private readonly names: RegExp | null;

  constructor(
    patient: { firstName: string; lastName?: string | null },
    private readonly restoreAs = patient.firstName,
  ) {
    // Full name first, then each part with 3+ letters ("Ana", "Souza").
    const full = `${patient.firstName} ${patient.lastName ?? ''}`.trim();
    const parts = [full, ...full.split(/\s+/)]
      .filter((p) => p.length >= 3)
      .sort((a, b) => b.length - a.length);
    const variants = [...new Set(parts.flatMap((p) => [p, stripAccents(p)]))];
    this.names = variants.length
      ? new RegExp(
          `(?<![\\p{L}])(?:${variants.map(escape).join('|')})(?![\\p{L}])`,
          'giu',
        )
      : null;
  }

  redact(text: string): string {
    // Identifiers first: an e-mail may contain the name.
    let out = text;
    for (const [pattern, token] of PATTERNS) {
      out = out.replace(pattern, token);
    }
    if (this.names) {
      out = out.replace(this.names, PATIENT_TOKEN);
    }
    // "[PACIENTE] [PACIENTE]" from first + last name collapses to one.
    return out.replace(/\[PACIENTE\](?:\s+\[PACIENTE\])+/g, PATIENT_TOKEN);
  }

  restore(text: string): string {
    return text.split(PATIENT_TOKEN).join(this.restoreAs);
  }
}
