import { useEffect, useId, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Info, SendHorizontal } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Textarea } from '../ui/Textarea';
import { apiErrorMessage } from '../agenda/agendaModel';
import { aiService, patientChatService, type ChatCitation, type ChatMessage } from '../../services/ai.service';
import { cn } from '../../utils/cn';

export interface PatientChatProps {
  clinicId: string;
  patientId: string;
  /** Opens the cited record entry in the timeline. */
  onOpenSource: (citation: ChatCitation) => void;
  /** The patient asked for no AI in their care: nothing is offered. */
  aiOptOut?: boolean;
}

/** Answer text with [n] markers turned into buttons to the cited source. */
function AnswerText({ message, onOpen }: { message: ChatMessage; onOpen: (c: ChatCitation) => void }) {
  const byNumber = new Map(message.citations.map((c) => [c.n, c]));
  return (
    <p className="whitespace-pre-line leading-relaxed">
      {message.content.split(/(\[\d+\])/g).map((part, i) => {
        const match = /^\[(\d+)\]$/.exec(part);
        const citation = match ? byNumber.get(Number(match[1])) : undefined;
        if (!citation) return <span key={i}>{part}</span>;
        return (
          <button
            key={i}
            type="button"
            onClick={() => onOpen(citation)}
            aria-label={`Fonte ${citation.n}: ${citation.label}`}
            className="mx-0.5 rounded bg-primary-100 px-1 text-xs font-semibold text-primary-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:bg-primary-900 dark:text-primary-100"
          >
            {citation.n}
          </button>
        );
      })}
    </p>
  );
}

/**
 * Conversation with the patient's record. Answers come only from the
 * record and cite their sources; the thread belongs to this professional.
 */
export function PatientChat({ clinicId, patientId, onOpenSource, aiOptOut = false }: PatientChatProps) {
  const queryClient = useQueryClient();
  const inputId = useId();
  const endRef = useRef<HTMLDivElement>(null);
  const [question, setQuestion] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Only for answers given in this visit: the notice is not stored.
  const [partial, setPartial] = useState<Record<string, string>>({});

  const { data: status, isLoading: statusLoading, error: statusError } = useQuery({
    queryKey: ['ai-status', clinicId],
    queryFn: () => aiService.status(clinicId),
    enabled: !!clinicId && !aiOptOut,
    staleTime: 5 * 60 * 1000,
  });
  const available = !aiOptOut && !!status?.enabled;

  const key = ['patient-chat', clinicId, patientId];
  const { data, isLoading: historyLoading, error: loadError } = useQuery({
    queryKey: key,
    queryFn: () => patientChatService.history(clinicId, patientId),
    enabled: !!clinicId && !!patientId && available,
    retry: false,
  });
  const isLoading = statusLoading || historyLoading;

  const messages = data?.messages ?? [];
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length, pending]);

  // Said up front: before, the chat only refused after a question was sent.
  if (aiOptOut || (status && !status.enabled)) {
    return (
      <Card className="flex items-start gap-3 p-6 text-sm text-fg-muted">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          {aiOptOut
            ? 'Este paciente pediu para não usar inteligência artificial no atendimento, então o assistente fica desligado para ele. Para mudar, edite a ficha do paciente.'
            : status?.installed === false
              ? 'O assistente de IA não está configurado nesta instalação do sistema.'
              : 'O assistente está desligado nesta clínica. O dono da clínica pode ligá-lo em Configurações.'}
        </p>
      </Card>
    );
  }

  if (statusError) {
    return (
      <Card className="p-6 text-sm text-fg-muted">
        {apiErrorMessage(statusError, 'Não foi possível verificar se o assistente está disponível. Recarregue a página.')}
      </Card>
    );
  }

  if (loadError) {
    return (
      <Card className="p-6 text-sm text-fg-muted">
        {apiErrorMessage(loadError, 'O assistente não está disponível para este paciente.')}
      </Card>
    );
  }

  const send = async () => {
    const text = question.trim();
    if (!text || pending) return;
    setPending(text);
    setQuestion('');
    setError(null);
    try {
      const { asked, replied, contextNotice } = await patientChatService.ask(clinicId, patientId, text);
      if (contextNotice) setPartial((current) => ({ ...current, [replied.id]: contextNotice }));
      queryClient.setQueryData<{ notice: string; messages: ChatMessage[] }>(key, (current) => ({
        notice: current?.notice ?? '',
        messages: [...(current?.messages ?? []), asked, replied],
      }));
    } catch (err) {
      setQuestion(text);
      setError(apiErrorMessage(err));
    } finally {
      setPending(null);
    }
  };

  return (
    <Card className="flex flex-col overflow-hidden">
      <p className="flex items-start gap-2 border-b border-line bg-surface-muted px-5 py-3 text-xs text-fg-muted">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {data?.notice ?? 'Apoio à decisão baseado só no prontuário.'} Sua conversa é visível só para você.
      </p>

      <div role="log" aria-label="Conversa sobre o paciente" className="max-h-[60vh] min-h-64 space-y-4 overflow-y-auto px-5 py-4" aria-busy={!!pending}>
        {isLoading ? (
          <p className="text-sm text-fg-subtle">Carregando conversa…</p>
        ) : messages.length === 0 && !pending ? (
          <div className="py-10 text-center text-sm text-fg-subtle">
            <Bot className="mx-auto mb-2 size-8 text-primary-500" aria-hidden="true" />
            Pergunte sobre a evolução, a dor, as faltas ou as próximas sessões deste paciente.
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
              <div
                className={cn(
                  'max-w-[85%] rounded-2xl px-4 py-2.5 text-sm',
                  m.role === 'user'
                    ? 'rounded-br-md bg-primary-700 text-white dark:bg-primary-500 dark:text-primary-950'
                    : 'rounded-bl-md border border-line bg-surface text-fg',
                )}
              >
                <span className="sr-only">{m.role === 'user' ? 'Você:' : 'Assistente:'}</span>
                {m.role === 'assistant' ? <AnswerText message={m} onOpen={onOpenSource} /> : <p className="whitespace-pre-line">{m.content}</p>}
                {m.role === 'assistant' && m.citations.length > 0 && (
                  <ul aria-label="Fontes" className="mt-2 flex flex-wrap gap-1.5 border-t border-line pt-2">
                    {m.citations.map((c) => (
                      <li key={c.n}>
                        <button
                          type="button"
                          onClick={() => onOpenSource(c)}
                          className="rounded-full bg-surface-muted px-2 py-0.5 text-xs text-fg-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                        >
                          {c.n}. {c.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {m.role === 'assistant' && partial[m.id] && (
                  <p className="mt-2 flex items-start gap-1.5 border-t border-line pt-2 text-xs text-fg-muted">
                    <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    {partial[m.id]}
                  </p>
                )}
              </div>
            </div>
          ))
        )}
        {pending && (
          <>
            <div className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary-700/80 px-4 py-2.5 text-sm text-white">{pending}</div>
            </div>
            <p className="text-sm text-fg-subtle">Consultando o prontuário…</p>
          </>
        )}
        <div ref={endRef} />
      </div>

      <form
        className="flex items-end gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          Pergunta sobre o paciente
        </label>
        <Textarea
          id={inputId}
          rows={1}
          maxLength={1000}
          className="min-h-10 resize-none"
          placeholder="Ex.: como evoluiu a dor nas últimas sessões?"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <Button type="submit" size="icon" aria-label="Enviar pergunta" loading={!!pending} disabled={!question.trim() || isLoading}>
          <SendHorizontal aria-hidden="true" />
        </Button>
      </form>
      {error && (
        <p role="alert" className="px-5 pb-3 text-sm text-danger-700 dark:text-danger-300">
          {error}
        </p>
      )}
    </Card>
  );
}
