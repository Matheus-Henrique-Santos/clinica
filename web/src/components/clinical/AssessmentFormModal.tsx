import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { Textarea } from '../ui/Textarea';
import { clinicalRecordsService } from '../../services/clinicalRecords.service';
import { toast } from '../../store/toastStore';
import { apiErrorMessage } from '../../utils/apiError';
import { nullIfBlank, painFromInput, todayIso } from './format';
import type { AssessmentKind, PatientAssessment } from '../../types';
import { ASSESSMENT_SECTIONS } from './labels';

type SectionName = (typeof ASSESSMENT_SECTIONS)[number]['name'];

type FormValues = Record<SectionName, string> & {
  kind: AssessmentKind;
  assessmentDate: string;
  painLevel: string;
};

export interface AssessmentFormModalProps {
  open: boolean;
  onClose: () => void;
  clinicId: string;
  patientId: string;
  assessment?: PatientAssessment | null;
  onSaved: () => void;
}

export function AssessmentFormModal({ open, onClose, clinicId, patientId, assessment, onSaved }: AssessmentFormModalProps) {
  const isEditing = !!assessment;
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<FormValues>();

  useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    reset({
      kind: assessment?.kind ?? 'initial',
      assessmentDate: assessment?.assessmentDate ?? todayIso(),
      painLevel: assessment?.painLevel?.toString() ?? '',
      ...Object.fromEntries(ASSESSMENT_SECTIONS.map((s) => [s.name, assessment?.[s.name] ?? ''])),
    } as FormValues);
  }, [open, assessment, reset]);

  const onSubmit = async (values: FormValues) => {
    setSubmitError(null);
    const content = {
      ...Object.fromEntries(ASSESSMENT_SECTIONS.map((s) => [s.name, nullIfBlank(values[s.name])])),
      painLevel: painFromInput(values.painLevel),
      kind: values.kind,
    };
    try {
      if (isEditing) {
        await clinicalRecordsService.updateAssessment(clinicId, assessment.id, content);
      } else {
        await clinicalRecordsService.createAssessment(clinicId, patientId, {
          ...content,
          assessmentDate: values.assessmentDate,
        });
      }
      toast.success('Avaliação salva como rascunho');
      onSaved();
      onClose();
    } catch (error) {
      setSubmitError(apiErrorMessage(error, 'Não foi possível salvar a avaliação.'));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? 'Editar avaliação' : 'Nova avaliação'}
      description="Anamnese e exame físico. Fica como rascunho, visível só para você, até ser assinada."
      className="max-w-3xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" form="assessment-form" loading={isSubmitting}>
            Salvar rascunho
          </Button>
        </>
      }
    >
      <form id="assessment-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Tipo">
            <Select {...register('kind')}>
              <option value="initial">Avaliação inicial</option>
              <option value="reassessment">Reavaliação</option>
            </Select>
          </Field>
          <Field label="Data">
            <Input type="date" max={todayIso()} disabled={isEditing} {...register('assessmentDate')} />
          </Field>
          <Field label="Dor (EVA 0–10)">
            <Select {...register('painLevel')}>
              <option value="">Não avaliada</option>
              {Array.from({ length: 11 }, (_, n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {ASSESSMENT_SECTIONS.map((section) => (
            <Field
              key={section.name}
              label={section.label}
              hint={'required' in section ? 'Exigido para assinar' : undefined}
            >
              <Textarea rows={3} maxLength={4000} {...register(section.name)} />
            </Field>
          ))}
        </div>

        {submitError && (
          <p role="alert" className="text-sm font-medium text-danger-600 dark:text-danger-400">
            {submitError}
          </p>
        )}
      </form>
    </Modal>
  );
}
