import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';
import { Textarea } from '../ui/Textarea';
import { EmptyState } from '../ui/EmptyState';
import { CalendarX2 } from 'lucide-react';
import { appointmentsService } from '../../services/appointments.service';
import { evolutionsService } from '../../services/evolutions.service';
import { patientsService } from '../../services/patients.service';
import { professionalsService } from '../../services/professionals.service';
import { toast } from '../../store/toastStore';
import { apiErrorMessage } from '../../utils/apiError';
import { nullIfBlank, painFromInput, todayIso } from './format';
import { AppointmentStatus, type Evolution } from '../../types';

/** How far back a professional can pick a session to document. */
const DOCUMENTABLE_DAYS = 30;

/** Sessions from the last weeks up to tomorrow, as an API window. */
function documentableRange(now = new Date()) {
  const start = new Date(now);
  start.setDate(start.getDate() - DOCUMENTABLE_DAYS);
  const end = new Date(now);
  end.setDate(end.getDate() + 1);
  return { startDate: start.toISOString(), endDate: end.toISOString() };
}

const UNDOCUMENTABLE = new Set<AppointmentStatus>([
  AppointmentStatus.CANCELLED,
  AppointmentStatus.NO_SHOW,
  AppointmentStatus.NO_SHOW_WITHOUT_WARNING,
  AppointmentStatus.RESCHEDULED,
]);

const SOAP = [
  { name: 'subjective', label: 'S — Subjetivo', hint: 'O que o paciente relata: queixa, dor, evolução desde a última sessão.' },
  { name: 'objective', label: 'O — Objetivo', hint: 'O que foi observado e medido: ADM, força, testes, sinais.' },
  { name: 'assessment', label: 'A — Avaliação', hint: 'Raciocínio clínico e resposta ao tratamento.' },
  { name: 'plan', label: 'P — Plano', hint: 'Conduta desta sessão e das próximas.' },
] as const;

interface FormValues {
  appointmentId: string;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  painLevel: string;
  notes: string;
}

export interface EvolutionFormModalProps {
  open: boolean;
  onClose: () => void;
  clinicId: string;
  currentUserId?: string;
  /** Draft being edited; omitted to start a new one. */
  evolution?: Evolution | null;
  /** Preselects the session (e.g. opened from the agenda). */
  appointmentId?: string;
  onSaved: (evolution: Evolution) => void;
}

export function EvolutionFormModal({
  open,
  onClose,
  clinicId,
  currentUserId,
  evolution,
  appointmentId,
  onSaved,
}: EvolutionFormModalProps) {
  const isEditing = !!evolution;
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { data: professionals } = useQuery({
    queryKey: ['professionals', clinicId],
    queryFn: () => professionalsService.list(clinicId),
    enabled: open && !isEditing && !!clinicId,
  });
  const me = professionals?.find((p) => p.userId === currentUserId && p.isActive !== false);

  const { data: appointments, isLoading: loadingSessions } = useQuery({
    queryKey: ['appointments', clinicId, 'documentable', me?.id, todayIso()],
    queryFn: () => appointmentsService.list(clinicId, { ...documentableRange(), professionalId: me?.id }),
    enabled: open && !isEditing && !!me,
  });
  const { data: documented } = useQuery({
    queryKey: ['evolutions', clinicId, 'by-professional', me?.id, todayIso()],
    queryFn: () => {
      const { startDate, endDate } = documentableRange();
      // Same window as the sessions, so the 200-record page never hides one.
      return evolutionsService.list(clinicId, {
        professionalId: me?.id,
        from: todayIso(new Date(startDate)),
        to: todayIso(new Date(endDate)),
      });
    },
    enabled: open && !isEditing && !!me,
  });
  const { data: patients } = useQuery({
    queryKey: ['patients', clinicId],
    queryFn: () => patientsService.list(clinicId),
    enabled: open && !isEditing && !!clinicId,
  });

  const patientName = useMemo(
    () => new Map(patients?.map((p) => [p.id, `${p.firstName} ${p.lastName ?? ''}`.trim()])),
    [patients],
  );
  const sessions = useMemo(() => {
    const done = new Set(documented?.map((e) => e.appointmentId));
    return (appointments ?? [])
      .filter((a) => a.patientId && !UNDOCUMENTABLE.has(a.status) && !done.has(a.id))
      .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());
  }, [appointments, documented]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>();

  useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    reset({
      appointmentId: appointmentId ?? '',
      subjective: evolution?.subjective ?? '',
      objective: evolution?.objective ?? '',
      assessment: evolution?.assessment ?? '',
      plan: evolution?.plan ?? '',
      painLevel: evolution?.painLevel?.toString() ?? '',
      notes: evolution?.notes ?? '',
    });
  }, [open, evolution, appointmentId, reset]);

  const onSubmit = async (values: FormValues) => {
    setSubmitError(null);
    const content = {
      subjective: nullIfBlank(values.subjective),
      objective: nullIfBlank(values.objective),
      assessment: nullIfBlank(values.assessment),
      plan: nullIfBlank(values.plan),
      painLevel: painFromInput(values.painLevel),
      notes: nullIfBlank(values.notes),
    };
    try {
      const saved = isEditing
        ? await evolutionsService.update(clinicId, evolution.id, content)
        : await evolutionsService.create(clinicId, values.appointmentId, content);
      toast.success('Rascunho salvo', 'Revise e assine quando estiver completo.');
      onSaved(saved);
      onClose();
    } catch (error) {
      setSubmitError(apiErrorMessage(error, 'Não foi possível salvar a evolução.'));
    }
  };

  const notProfessional = !isEditing && professionals !== undefined && !me;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? 'Editar evolução' : 'Nova evolução'}
      description="Registro SOAP da sessão. Fica como rascunho, visível só para você, até ser assinado."
      className="max-w-2xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" form="evolution-form" loading={isSubmitting} disabled={notProfessional}>
            Salvar rascunho
          </Button>
        </>
      }
    >
      {notProfessional ? (
        <EmptyState
          icon={CalendarX2}
          title="Sem cadastro de profissional"
          description="Só profissionais da clínica registram evoluções. Peça ao responsável para vincular seu usuário a um profissional."
        />
      ) : (
        <form id="evolution-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {!isEditing && (
            <Field
              label="Sessão"
              required
              error={errors.appointmentId?.message}
              hint={
                !loadingSessions && sessions.length === 0
                  ? `Nenhuma sessão sua sem evolução nos últimos ${DOCUMENTABLE_DAYS} dias.`
                  : undefined
              }
            >
              <Select {...register('appointmentId', { required: 'Escolha a sessão atendida' })}>
                <option value="">{loadingSessions ? 'Carregando sessões…' : 'Selecione a sessão'}</option>
                {sessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {new Date(session.startTime).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                    {' — '}
                    {patientName.get(session.patientId ?? '') ?? 'Paciente'}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {SOAP.map((section) => (
              <Field key={section.name} label={section.label} hint={section.hint}>
                <Textarea rows={4} maxLength={4000} {...register(section.name)} />
              </Field>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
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
            <Field label="Observações">
              <Textarea rows={2} maxLength={4000} {...register('notes')} />
            </Field>
          </div>

          {submitError && (
            <p role="alert" className="text-sm font-medium text-danger-600 dark:text-danger-400">
              {submitError}
            </p>
          )}
        </form>
      )}
    </Modal>
  );
}
