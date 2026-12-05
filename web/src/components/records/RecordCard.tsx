import { useId, useState } from 'react';
import { FilePenLine, MessageSquarePlus, PenLine, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Textarea } from '../ui/Textarea';
import { apiErrorMessage } from '../agenda/agendaModel';
import type { Addendum, RecordIntegrity, RecordStatus } from '../../types';

export interface RecordSection {
  key: string;
  label: string;
  letter?: string;
  value: string | null;
}

export interface RecordCardProps {
  /** Element id, so chat citations can scroll to this entry. */
  anchorId?: string;
  heading: string;
  subheading?: string;
  status: RecordStatus;
  signedAt: string | null;
  integrity?: RecordIntegrity;
  sections: RecordSection[];
  addenda?: Addendum[];
  /** Actions on the draft are offered only to its author. */
  isAuthor: boolean;
  /** Writing addenda needs a professional profile. */
  canWrite: boolean;
  onEdit: () => void;
  onSign: () => Promise<void>;
  onDiscard: () => Promise<void>;
  onAddendum: (text: string) => Promise<void>;
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** One evolution or assessment in the patient's timeline. */
export function RecordCard({
  anchorId,
  heading,
  subheading,
  status,
  signedAt,
  integrity,
  sections,
  addenda = [],
  isAuthor,
  canWrite,
  onEdit,
  onSign,
  onDiscard,
  onAddendum,
}: RecordCardProps) {
  const [mode, setMode] = useState<'idle' | 'confirm-sign' | 'confirm-discard' | 'addendum'>('idle');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const addendumId = useId();

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setMode('idle');
      setText('');
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const filled = sections.filter((s) => s.value?.trim());
  const signed = status === 'signed';

  return (
    <Card id={anchorId} tabIndex={-1} className="overflow-hidden scroll-mt-24 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <h3 className="font-semibold text-fg first-letter:uppercase">{heading}</h3>
          {subheading && <p className="text-sm text-fg-subtle">{subheading}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {integrity === 'altered' ? (
            <Badge tone="danger">
              <ShieldAlert className="size-3.5" aria-hidden="true" />
              Conteúdo alterado após assinatura
            </Badge>
          ) : signed ? (
            <Badge tone={integrity === 'unverified' ? 'neutral' : 'success'}>
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              {integrity === 'unverified'
                ? 'Registro anterior à assinatura'
                : `Assinado ${signedAt ? formatDateTime(signedAt) : ''}`}
            </Badge>
          ) : (
            <Badge tone="warning" dot>
              Rascunho
            </Badge>
          )}
        </div>
      </div>

      <dl className="divide-y divide-line">
        {filled.length === 0 ? (
          <p className="px-5 py-4 text-sm text-fg-subtle">Nenhum campo preenchido.</p>
        ) : (
          filled.map((s) => (
            <div key={s.key} className="grid gap-1 px-5 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
              <dt className="flex items-center gap-2 text-sm font-semibold text-fg-muted">
                {s.letter && (
                  <span className="inline-flex size-6 items-center justify-center rounded-lg bg-primary-50 text-xs font-bold text-primary-800 dark:bg-primary-950 dark:text-primary-200" aria-hidden="true">
                    {s.letter}
                  </span>
                )}
                {s.label}
              </dt>
              <dd className="whitespace-pre-line text-sm leading-relaxed text-fg">{s.value}</dd>
            </div>
          ))
        )}
      </dl>

      {addenda.length > 0 && (
        <section aria-label="Adendos" className="border-t border-line bg-surface-muted/60 px-5 py-3">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-subtle">Adendos</h4>
          <ol className="space-y-2">
            {addenda.map((a) => (
              <li key={a.id} id={`addendum-${a.id}`} tabIndex={-1} className="scroll-mt-24 rounded-control border border-line bg-surface px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500">
                <p className="whitespace-pre-line text-fg">{a.text}</p>
                <p className="mt-1 text-xs text-fg-subtle">
                  {a.authorName ?? 'Profissional'} · {formatDateTime(a.createdAt)}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {(isAuthor && !signed) || (signed && canWrite) ? (
        <div className="border-t border-line px-5 py-3">
          {error && (
            <p role="alert" className="mb-2 text-sm text-danger-700 dark:text-danger-300">
              {error}
            </p>
          )}
          {mode === 'confirm-sign' ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-fg">Assinar torna o registro definitivo. Correções depois só por adendo.</p>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setMode('idle')} disabled={busy}>
                  Voltar
                </Button>
                <Button size="sm" loading={busy} onClick={() => run(onSign)}>
                  Assinar agora
                </Button>
              </div>
            </div>
          ) : mode === 'confirm-discard' ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-danger-800 dark:text-danger-200">Descartar este rascunho?</p>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setMode('idle')} disabled={busy}>
                  Voltar
                </Button>
                <Button variant="danger" size="sm" loading={busy} onClick={() => run(onDiscard)}>
                  Descartar
                </Button>
              </div>
            </div>
          ) : mode === 'addendum' ? (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) void run(() => onAddendum(text));
              }}
            >
              <label htmlFor={addendumId} className="text-sm font-medium text-fg">
                Adendo
              </label>
              <Textarea id={addendumId} rows={2} maxLength={8000} value={text} onChange={(e) => setText(e.target.value)} />
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setMode('idle')} disabled={busy}>
                  Cancelar
                </Button>
                <Button type="submit" size="sm" loading={busy} disabled={!text.trim()}>
                  Registrar adendo
                </Button>
              </div>
            </form>
          ) : signed ? (
            <Button variant="ghost" size="sm" onClick={() => setMode('addendum')}>
              <MessageSquarePlus aria-hidden="true" />
              Adicionar adendo
            </Button>
          ) : (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="danger-soft" size="sm" onClick={() => setMode('confirm-discard')}>
                <Trash2 aria-hidden="true" />
                Descartar
              </Button>
              <Button variant="outline" size="sm" onClick={onEdit}>
                <FilePenLine aria-hidden="true" />
                Editar
              </Button>
              <Button size="sm" onClick={() => setMode('confirm-sign')}>
                <PenLine aria-hidden="true" />
                Assinar
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </Card>
  );
}
