import { AiProvider, AiRequest, AiResponse } from './ai-provider';

const SOAP_KEYS = ['subjective', 'objective', 'assessment', 'plan'] as const;
const SOAP_HINTS: Record<(typeof SOAP_KEYS)[number], string> = {
  subjective:
    'Registre o relato do paciente e a intensidade da dor (EVA 0–10).',
  objective:
    'Inclua achados mensuráveis: amplitude de movimento, força, testes especiais.',
  assessment: 'Compare com a sessão anterior e com os objetivos do tratamento.',
  plan: 'Descreva a conduta realizada e o plano para a próxima sessão.',
};

/** Light clean-up so the fake "correction" visibly does something. */
export function tidy(text: string): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (!collapsed) return collapsed;
  const capitalized = collapsed[0].toUpperCase() + collapsed.slice(1);
  return /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
}

/**
 * Local, deterministic stand-in for a model: used in development without a
 * key and in tests. It understands the same JSON contract the real prompts
 * ask for, so the whole flow (redaction, parsing, usage) runs for real.
 */
export class FakeAiProvider implements AiProvider {
  readonly name = 'fake';
  /** Last request seen, for tests that check what would leave the server. */
  lastRequest?: AiRequest;

  complete(request: AiRequest): Promise<AiResponse> {
    this.lastRequest = request;
    const input = request.messages[request.messages.length - 1]?.content ?? '';
    const text = JSON.stringify(this.answer(request.task, input));
    return Promise.resolve({
      text,
      model: 'fake-1',
      inputTokens: Math.ceil((request.system.length + input.length) / 4),
      outputTokens: Math.ceil(text.length / 4),
    });
  }

  private answer(task: string, input: string): unknown {
    const payload = parse(input);
    const fields = (payload.fields ?? {}) as Record<string, string>;
    switch (task) {
      case 'record.correct':
        return {
          fields: Object.fromEntries(
            Object.entries(fields).map(([k, v]) => [k, tidy(v)]),
          ),
        };
      case 'record.soap':
        return {
          fields: {
            subjective: tidy(
              typeof payload.text === 'string' ? payload.text : '',
            ),
          },
        };
      case 'record.suggest':
        return {
          suggestions: SOAP_KEYS.filter((k) => !fields[k]?.trim()).map(
            (k) => SOAP_HINTS[k],
          ),
        };
      case 'evidence.query':
        return { query: 'physical therapy modalities AND pain' };
      case 'evidence.summary': {
        const articles = Array.isArray(payload.articles)
          ? (payload.articles as Array<{ pmid?: unknown }>)
          : [];
        const pmids = articles
          .map((a) => (typeof a.pmid === 'string' ? a.pmid : ''))
          .filter(Boolean);
        return {
          summary:
            'Resumo de demonstração gerado localmente a partir dos artigos retornados.',
          points: pmids.slice(0, 2).map((pmid) => ({
            text: `Ponto de demonstração sustentado pelo artigo ${pmid}.`,
            pmids: [pmid],
          })),
        };
      }
      case 'chat.answer': {
        const excerpts = Array.isArray(payload.excerpts)
          ? (payload.excerpts as Array<{ n?: unknown; text?: unknown }>)
          : [];
        const first = excerpts[0];
        if (!first || typeof first.text !== 'string') {
          return { answer: 'Não consta no prontuário.', citations: [] };
        }
        const line = first.text.split('\n').slice(0, 2).join(' ');
        return {
          answer: `Segundo o prontuário: ${line} [1]`,
          citations: [1],
        };
      }
      default:
        return { text: input };
    }
  }
}

function parse(input: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(input);
    return value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
