import { useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { Textarea } from '../ui/Textarea';
import { apiErrorMessage } from '../agenda/agendaModel';
import { AiAssistPanel } from './AiAssistPanel';
import { EvidencePanel } from './EvidencePanel';
import { ASSESSMENT_FIELDS, SOAP_FIELDS } from '../../services/records.service';
import type { AssessmentKind } from '../../types';

export type RecordDraft = Record<string, string>;

export interface RecordEditorModalProps {
  open: boolean;
  onClose: () => void;
  variant: 'evolution' | 'assessment';
  title: string;
  description?: string;
  initial?: RecordDraft;
  /** Saves the draft; the dialog shows any API refusal inside it. */
  onSave: (draft: RecordDraft) => Promise<void>;
  /** Enables the AI writing assistant (evolutions only). */
  assistant?: { clinicId: string; patientId: string; aiOptOut?: boolean };
}

const today = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Editor for a draft: the four SOAP fields of a session, or the anamnesis
 * and evaluation fields. Saving never signs; signing is a separate action.
 */
export function RecordEditorModal({ open, onClose, variant, title, description, initial, onSave, assistant }: RecordEditorModalProps) {
  const [draft, setDraft] = useState<RecordDraft>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Read on opening only, so a parent re-render never wipes what is typed.
  const initialRef = useRef(initial);
  useEffect(() => {
    initialRef.current = initial;
  });
  useEffect(() => {
    if (open) {
      const start = initialRef.current;
      setDraft(variant === 'assessment' ? { kind: 'initial', assessmentDate: today(), ...start } : { ...start });
      setError(null);
    }
  }, [open, variant]);

  const set = (key: string, value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const fields = variant === 'evolution' ? SOAP_FIELDS : ASSESSMENT_FIELDS;
  const empty = fields.every((f) => !draft[f.key]?.trim());

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave(draft);
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={() => !saving && onClose()} title={title} description={description} className="max-w-3xl">
      <form onSubmit={submit} className="space-y-5" noValidate>
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-control border border-danger-200 bg-danger-50 px-3.5 py-3 text-sm text-danger-800 dark:border-danger-800 dark:bg-danger-950 dark:text-danger-200"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {variant === 'assessment' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tipo" required>
              <Select id="assessment-kind" value={draft.kind ?? 'initial'} onChange={(e) => set('kind', e.target.value as AssessmentKind)}>
                <option value="initial">Avaliação inicial</option>
                <option value="reassessment">Reavaliação</option>
              </Select>
            </Field>
            <Field label="Data da avaliação" required>
              <Input id="assessment-date" type="date" value={draft.assessmentDate ?? ''} onChange={(e) => set('assessmentDate', e.target.value)} />
            </Field>
          </div>
        )}

        <div className={variant === 'evolution' ? 'space-y-4' : 'grid gap-4 sm:grid-cols-2'}>
          {fields.map((f) => (
            <Field
              key={f.key}
              label={'letter' in f ? `${f.letter} · ${f.label}` : f.label}
              hint={'hint' in f ? f.hint : undefined}
            >
              <Textarea
                id={`record-${f.key}`}
                rows={variant === 'evolution' ? 3 : 2}
                maxLength={8000}
                value={draft[f.key] ?? ''}
                onChange={(e) => set(f.key, e.target.value)}
              />
            </Field>
          ))}
        </div>

        {variant === 'evolution' && assistant?.aiOptOut && (
          <p className="text-xs text-fg-subtle">Assistente de redação e embasamento desligados: este paciente pediu para não usar inteligência artificial.</p>
        )}
        {variant === 'evolution' && assistant && !assistant.aiOptOut && (
          <AiAssistPanel
            clinicId={assistant.clinicId}
            patientId={assistant.patientId}
            fields={draft}
            onApply={(changes) => setDraft((d) => ({ ...d, ...changes }))}
          />
        )}
        {variant === 'evolution' && assistant && !assistant.aiOptOut && (
          <EvidencePanel clinicId={assistant.clinicId} patientId={assistant.patientId} fields={draft} />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-xs text-fg-subtle">Salvo como rascunho. Depois de assinado, o registro não pode mais ser alterado.</p>
          <div className="flex gap-3">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" loading={saving} disabled={empty}>
              Salvar rascunho
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
