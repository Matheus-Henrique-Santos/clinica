import { useState } from 'react';
import { MessageSquarePlus, PenLine, Signature, Trash2 } from 'lucide-react';
import { Card, CardContent } from '../ui/Card';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Textarea } from '../ui/Textarea';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { PainMeter, RecordBadges } from './RecordBadges';
import { formatDateTime } from './format';
import { apiErrorMessage } from '../../utils/apiError';
import type { ClinicalAddendum, RecordIntegrity, RecordStatus } from '../../types';

export interface RecordSection {
  label: string;
  text: string | null;
  /** Needed before signing; shown as pending while the record is a draft. */
  required?: boolean;
}

export interface ClinicalRecordCardProps {
  heading: string;
  meta?: React.ReactNode;
  record: {
    status: RecordStatus;
    integrity: RecordIntegrity;
    authorUserId: string | null;
    legacy?: boolean;
    signedAt: string | null;
    painLevel: number | null;
    addenda: ClinicalAddendum[];
  };
  sections: RecordSection[];
  currentUserId?: string;
  /** Whether the user may write addenda (professionals of the clinic). */
  canAddAddendum: boolean;
  onEdit: () => void;
  onSign: () => Promise<unknown>;
  onDiscard: () => Promise<unknown>;
  onAddAddendum: (text: string) => Promise<unknown>;
}

/**
 * One chart entry: content, status, addenda and the actions the current
 * user may take on it (edit/sign/discard for the author's drafts, addendum
 * for signed records).
 */
export function ClinicalRecordCard({
  heading,
  meta,
  record,
  sections,
  currentUserId,
  canAddAddendum,
  onEdit,
  onSign,
  onDiscard,
  onAddAddendum,
}: ClinicalRecordCardProps) {
  const [confirming, setConfirming] = useState<'sign' | 'discard' | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [writingAddendum, setWritingAddendum] = useState(false);
  const [addendum, setAddendum] = useState('');
  const [addendumError, setAddendumError] = useState<string | null>(null);

  const isDraft = record.status === 'draft' && !record.legacy;
  const isMine = !!currentUserId && record.authorUserId === currentUserId;
  const missing = sections.filter((s) => s.required && !s.text?.trim());

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      setConfirming(null);
    } catch (error) {
      setActionError(apiErrorMessage(error, 'Não foi possível concluir a ação.'));
    } finally {
      setBusy(false);
    }
  };

  const saveAddendum = async () => {
    if (!addendum.trim()) {
      setAddendumError('Escreva o adendo antes de salvar');
      return;
    }
    setBusy(true);
    setAddendumError(null);
    try {
      await onAddAddendum(addendum);
      setAddendum('');
      setWritingAddendum(false);
    } catch (error) {
      setAddendumError(apiErrorMessage(error, 'Não foi possível salvar o adendo.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card role="article" aria-label={heading} className={isDraft ? 'border-dashed' : undefined}>
      <CardContent className="space-y-4 pt-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-semibold text-fg">{heading}</h2>
            {meta && <div className="mt-0.5 text-sm text-fg-muted">{meta}</div>}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {record.painLevel !== null && <PainMeter level={record.painLevel} />}
            <RecordBadges status={record.status} integrity={record.integrity} />
          </div>
        </header>

        <dl className="grid gap-3 sm:grid-cols-2">
          {sections.map((section) =>
            section.text?.trim() || (isDraft && section.required) ? (
              <div key={section.label} className="rounded-control bg-surface-muted/60 p-3">
                <dt className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">{section.label}</dt>
                <dd className="mt-1 whitespace-pre-line text-sm text-fg">
                  {section.text?.trim() || <span className="italic text-fg-subtle">Pendente</span>}
                </dd>
              </div>
            ) : null,
          )}
        </dl>

        {record.addenda.length > 0 && (
          <section aria-label="Adendos" className="space-y-2 border-l-2 border-primary-200 pl-4 dark:border-primary-800">
            {record.addenda.map((item) => (
              <div key={item.id}>
                <p className="text-xs font-medium text-fg-muted">
                  Adendo · {item.authorName} · {formatDateTime(item.createdAt)}
                </p>
                <p className="whitespace-pre-line text-sm text-fg">{item.text}</p>
              </div>
            ))}
          </section>
        )}

        {!isDraft && record.signedAt && (
          <p className="text-xs text-fg-subtle">Assinado em {formatDateTime(record.signedAt)}</p>
        )}

        {writingAddendum && (
          <div className="space-y-2">
            <Field label="Adendo" error={addendumError ?? undefined} hint="O texto assinado não muda; o adendo fica registrado abaixo dele.">
              <Textarea rows={3} value={addendum} onChange={(e) => setAddendum(e.target.value)} maxLength={4000} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setWritingAddendum(false)} disabled={busy}>
                Cancelar
              </Button>
              <Button size="sm" onClick={saveAddendum} loading={busy}>
                Salvar adendo
              </Button>
            </div>
          </div>
        )}

        {actionError && !confirming && (
          <p role="alert" className="text-sm font-medium text-danger-600 dark:text-danger-400">
            {actionError}
          </p>
        )}

        <footer className="flex flex-wrap justify-end gap-2">
          {isDraft && isMine && (
            <>
              <Button variant="ghost" size="sm" onClick={() => setConfirming('discard')}>
                <Trash2 aria-hidden="true" />
                Descartar
              </Button>
              <Button variant="outline" size="sm" onClick={onEdit}>
                <PenLine aria-hidden="true" />
                Editar
              </Button>
              <Button size="sm" onClick={() => setConfirming('sign')}>
                <Signature aria-hidden="true" />
                Assinar
              </Button>
            </>
          )}
          {!isDraft && canAddAddendum && !writingAddendum && (
            <Button variant="outline" size="sm" onClick={() => setWritingAddendum(true)}>
              <MessageSquarePlus aria-hidden="true" />
              Adicionar adendo
            </Button>
          )}
        </footer>
      </CardContent>

      <ConfirmDialog
        open={confirming === 'sign'}
        onClose={() => setConfirming(null)}
        onConfirm={() => run(onSign)}
        title="Assinar registro"
        confirmLabel="Assinar"
        confirmVariant="primary"
        confirmDisabled={missing.length > 0}
        isLoading={busy}
        error={confirming === 'sign' ? actionError : null}
      >
        {missing.length > 0 ? (
          <p className="text-sm text-fg-muted">
            Preencha antes de assinar: <strong className="text-fg">{missing.map((s) => s.label).join(', ')}</strong>.
          </p>
        ) : (
          <p className="text-sm text-fg-muted">
            Depois de assinado, o texto não pode ser editado nem excluído. Correções entram como adendo, com seu nome e
            horário.
          </p>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirming === 'discard'}
        onClose={() => setConfirming(null)}
        onConfirm={() => run(onDiscard)}
        title="Descartar rascunho"
        confirmLabel="Descartar"
        isLoading={busy}
        error={confirming === 'discard' ? actionError : null}
      />
    </Card>
  );
}
