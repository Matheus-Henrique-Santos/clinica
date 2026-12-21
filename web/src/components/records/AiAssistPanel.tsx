import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Check, Lightbulb, ListTree, SpellCheck2, Sparkles, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { apiErrorMessage } from '../agenda/agendaModel';
import { aiService, type AssistAction, type AssistResult } from '../../services/ai.service';
import { SOAP_FIELDS, type SoapKey } from '../../services/records.service';
import { diffWords, numbersOf } from '../../utils/wordDiff';
import { cn } from '../../utils/cn';

export interface AiAssistPanelProps {
  clinicId: string;
  patientId: string;
  /** Current editor content. */
  fields: Record<string, string>;
  /** Writes accepted text into the editor (never saves). */
  onApply: (changes: Partial<Record<SoapKey, string>>) => void;
}

const ACTIONS: { id: AssistAction; label: string; icon: typeof SpellCheck2 }[] = [
  { id: 'correct', label: 'Corrigir texto', icon: SpellCheck2 },
  { id: 'soap', label: 'Organizar em SOAP', icon: ListTree },
  { id: 'suggest', label: 'Sugerir melhorias', icon: Lightbulb },
];

function Diff({ before, after }: { before: string; after: string }) {
  return (
    <p className="whitespace-pre-line text-sm leading-relaxed">
      {diffWords(before, after).map((part, i) =>
        part.type === 'same' ? (
          <span key={i}>{part.text}</span>
        ) : part.type === 'added' ? (
          <ins key={i} className="rounded bg-success-100 px-0.5 text-success-900 dark:bg-success-900 dark:text-success-100">
            <span className="sr-only">incluído: </span>
            {part.text}
          </ins>
        ) : (
          <del key={i} className="rounded bg-danger-100 px-0.5 text-danger-900 dark:bg-danger-900 dark:text-danger-100">
            <span className="sr-only">removido: </span>
            {part.text}
          </del>
        ),
      )}
    </p>
  );
}

/**
 * AI help inside the SOAP editor. Every proposal is shown as a diff and
 * only reaches the editor when the professional accepts it.
 */
export function AiAssistPanel({ clinicId, patientId, fields, onApply }: AiAssistPanelProps) {
  const [running, setRunning] = useState<AssistAction | null>(null);
  const [result, setResult] = useState<AssistResult | null>(null);
  const [baseline, setBaseline] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const { data: status } = useQuery({
    queryKey: ['ai-status', clinicId],
    queryFn: () => aiService.status(clinicId),
    enabled: !!clinicId,
    staleTime: 5 * 60 * 1000,
  });
  if (!status?.enabled) {
    return null;
  }

  const hasText = SOAP_FIELDS.some((f) => fields[f.key]?.trim());

  const run = async (action: AssistAction) => {
    setRunning(action);
    setError(null);
    setResult(null);
    try {
      const filled = Object.fromEntries(SOAP_FIELDS.filter((f) => fields[f.key]?.trim()).map((f) => [f.key, fields[f.key]]));
      const answer = await aiService.assist(
        clinicId,
        action === 'soap'
          ? { action, patientId, text: Object.values(filled).join('\n') }
          : { action, patientId, fields: filled },
      );
      setBaseline({ ...fields });
      setResult(answer);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setRunning(null);
    }
  };

  const proposals = result?.fields
    ? SOAP_FIELDS.filter((f) => typeof result.fields?.[f.key] === 'string' && result.fields[f.key] !== (baseline[f.key] ?? ''))
    : [];

  // Edited after the request: the proposal no longer matches the field.
  const isStale = (key: SoapKey) => (fields[key] ?? '') !== (baseline[key] ?? '');
  const ready = proposals.filter((f) => !isStale(f.key));

  const apply = (keys: SoapKey[]) => {
    onApply(Object.fromEntries(keys.map((k) => [k, result?.fields?.[k] ?? ''])));
    const remaining = proposals.filter((f) => !keys.includes(f.key));
    setResult(remaining.length && result ? { ...result, fields: Object.fromEntries(remaining.map((f) => [f.key, result.fields![f.key]])) } : null);
  };

  return (
    <section aria-labelledby="ai-assist-title" className="rounded-card border border-primary-200 bg-primary-50/50 p-4 dark:border-primary-900 dark:bg-primary-950/40">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="ai-assist-title" className="flex items-center gap-2 text-sm font-semibold text-fg">
          <Sparkles className="size-4 text-primary-600 dark:text-primary-400" aria-hidden="true" />
          Assistente de redação
        </h3>
        <div className="flex flex-wrap gap-2">
          {ACTIONS.map(({ id, label, icon: Icon }) => (
            <Button
              key={id}
              type="button"
              variant="outline"
              size="sm"
              loading={running === id}
              disabled={!hasText || (running !== null && running !== id)}
              onClick={() => run(id)}
            >
              <Icon aria-hidden="true" />
              {label}
            </Button>
          ))}
        </div>
      </div>
      <p className="mt-2 text-xs text-fg-subtle">
        Envia o texto clínico ao provedor de IA. Nome, CPF e contatos do paciente são trocados por códigos quando
        reconhecidos; evite citar parentes. As sugestões são apoio: revise antes de aplicar.
      </p>

      <div aria-live="polite">
        {error && (
          <p role="alert" className="mt-3 text-sm text-danger-700 dark:text-danger-300">
            {error}
          </p>
        )}

        {result?.suggestions && (
          <div className="mt-3 rounded-control border border-line bg-surface p-3">
            {result.suggestions.length === 0 ? (
              <p className="text-sm text-fg-muted">Nada a sugerir: a evolução está completa.</p>
            ) : (
              <ul className="list-disc space-y-1 pl-5 text-sm text-fg">
                {result.suggestions.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex justify-end">
              <Button type="button" variant="ghost" size="sm" onClick={() => setResult(null)}>
                Fechar
              </Button>
            </div>
          </div>
        )}

        {result?.fields && (
          <div className="mt-3 space-y-2">
            {proposals.length === 0 ? (
              <p className="rounded-control border border-line bg-surface p-3 text-sm text-fg-muted">Nenhuma alteração proposta.</p>
            ) : (
              proposals.map((f) => {
                const stale = isStale(f.key);
                const after = result.fields?.[f.key] ?? '';
                const numbersChanged = numbersOf(baseline[f.key] ?? '') !== numbersOf(after);
                return (
                  <div key={f.key} className="rounded-control border border-line bg-surface p-3">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">
                        {f.letter} · {f.label}
                      </span>
                      <Button type="button" variant="ghost" size="sm" disabled={stale} onClick={() => apply([f.key])}>
                        <Check aria-hidden="true" />
                        Aplicar
                      </Button>
                    </div>
                    <Diff before={baseline[f.key] ?? ''} after={after} />
                    {stale ? (
                      <p className="mt-2 text-xs font-medium text-warning-800 dark:text-warning-200">
                        Você editou este campo depois do pedido. Peça de novo para não perder a edição.
                      </p>
                    ) : (
                      numbersChanged && (
                        <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-warning-800 dark:text-warning-200">
                          <AlertTriangle className="size-3.5" aria-hidden="true" />
                          Números diferentes do original: confira medidas e escalas antes de aplicar.
                        </p>
                      )
                    )}
                  </div>
                );
              })
            )}
            <div className={cn('flex justify-end gap-2', proposals.length === 0 && 'hidden')}>
              <Button type="button" variant="ghost" size="sm" onClick={() => setResult(null)}>
                <X aria-hidden="true" />
                Descartar
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={ready.length === 0}
                onClick={() => apply(ready.map((f) => f.key))}
              >
                Aplicar todas
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
