import { useEffect, useState } from 'react';
import { useController, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Repeat, Sparkles } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { Textarea } from '../ui/Textarea';
import { PatientPicker } from '../agenda/PatientPicker';
import { FreeSlotPicker } from '../agenda/FreeSlotPicker';
import { SeriesPanel } from '../agenda/SeriesPanel';
import { apiErrorMessage, localDate, localTime, personName } from '../agenda/agendaModel';
import { appointmentsService } from '../../services/appointments.service';
import { professionalsService } from '../../services/professionals.service';
import { scheduleService } from '../../services/schedule.service';
import { seriesService, type SeriesRule } from '../../services/series.service';
import { toast } from '../../store/toastStore';
import type { Appointment } from '../../types';
import { calendarWeekday, clinicInstant } from '../../utils/datetime';
import { moneyText, parseMoney } from '../../utils/forms';

const appointmentSchema = z
  .object({
    patientId: z.string(),
    professionalId: z.string().min(1, 'Selecione um profissional'),
    appointmentTypeId: z.string(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data'),
    startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Informe o horário'),
    durationMinutes: z.coerce.number<string>().int('Use minutos inteiros').min(5, 'Mínimo de 5 minutos').max(480, 'Máximo de 8 horas'),
    value: z.string().refine((text) => {
      const amount = parseMoney(text);
      return amount === null || amount <= 99_999_999.99;
    }, 'Informe um valor como 150,00'),
    notes: z.string().max(1000, 'Use até 1000 caracteres'),
  });

type AppointmentFormInput = z.input<typeof appointmentSchema>;
type AppointmentFormData = z.output<typeof appointmentSchema>;

/** Pre-filled values when the form is opened from a click on the agenda. */
export interface AppointmentDraft {
  start: Date;
  end?: Date;
  professionalId?: string;
}

export interface AppointmentFormModalProps {
  open: boolean;
  onClose: () => void;
  clinicId: string;
  appointment?: Appointment | null;
  draft?: AppointmentDraft | null;
  /** Set for a professional, who books only for themself. */
  onlyProfessionalId?: string;
  onSuccess: () => void;
}

const DEFAULT_DURATION = 50;

function initialValues(
  appointment?: Appointment | null,
  draft?: AppointmentDraft | null,
  onlyProfessionalId?: string,
): AppointmentFormInput {
  if (appointment) {
    const start = new Date(appointment.startTime);
    const minutes = Math.round((new Date(appointment.endTime).getTime() - start.getTime()) / 60000);
    return {
      patientId: appointment.patientId ?? '',
      professionalId: appointment.professionalId,
      appointmentTypeId: appointment.appointmentTypeId ?? '',
      date: localDate(start),
      startTime: localTime(start),
      durationMinutes: String(minutes),
      value: moneyText(appointment.value),
      notes: appointment.notes ?? '',
    };
  }
  const start = draft?.start ?? new Date();
  const minutes = draft?.end ? Math.round((draft.end.getTime() - start.getTime()) / 60000) : DEFAULT_DURATION;
  return {
    patientId: '',
    professionalId: onlyProfessionalId ?? draft?.professionalId ?? '',
    appointmentTypeId: '',
    date: localDate(start),
    startTime: draft ? localTime(start) : '09:00',
    durationMinutes: String(minutes),
    value: '',
    notes: '',
  };
}

export function AppointmentFormModal({ open, onClose, clinicId, appointment, draft, onlyProfessionalId, onSuccess }: AppointmentFormModalProps) {
  const isEditing = !!appointment;
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [repeat, setRepeat] = useState(false);
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [sessions, setSessions] = useState(10);
  const queryClient = useQueryClient();

  const { data: professionals = [] } = useQuery({
    queryKey: ['professionals', clinicId],
    queryFn: () => professionalsService.list(clinicId),
    enabled: !!clinicId && open,
  });
  const { data: appointmentTypes = [] } = useQuery({
    queryKey: ['appointment-types', clinicId],
    queryFn: () => scheduleService.appointmentTypes(clinicId),
    enabled: !!clinicId && open,
  });

  const {
    control,
    register,
    handleSubmit,
    reset,
    getValues,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<AppointmentFormInput, unknown, AppointmentFormData>({
    resolver: zodResolver(appointmentSchema),
    defaultValues: initialValues(appointment, draft, onlyProfessionalId),
  });

  const { field: patientField } = useController({ control, name: 'patientId' });

  useEffect(() => {
    if (open) {
      reset(initialValues(appointment, draft, onlyProfessionalId));
      setSubmitError(null);
      setRepeat(false);
      setWeekdays([]);
      setSessions(10);
    }
  }, [open, appointment, draft, onlyProfessionalId, reset]);

  const [professionalId, appointmentTypeId, date, startTime, durationMinutes] = watch([
    'professionalId',
    'appointmentTypeId',
    'date',
    'startTime',
    'durationMinutes',
  ]);
  const selectedType = appointmentTypes.find((t) => t.id === appointmentTypeId);
  const today = localDate(new Date());
  const selectedStart = date && startTime ? clinicInstant(date, startTime).toISOString() : undefined;

  const duration = Number(durationMinutes);
  const seriesRule: SeriesRule | null =
    repeat && professionalId && /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(startTime) &&
    weekdays.length > 0 && sessions >= 1 && sessions <= 60 && (!!appointmentTypeId || (duration >= 5 && duration % 5 === 0))
      ? {
          professionalId,
          patientId: patientField.value || undefined,
          appointmentTypeId: appointmentTypeId || undefined,
          durationMinutes: appointmentTypeId ? undefined : duration,
          startDate: date,
          startTime,
          weekdays,
          sessions,
        }
      : null;
  const seriesPreview = useQuery({
    queryKey: ['series-preview', clinicId, seriesRule],
    queryFn: () => seriesService.preview(clinicId, seriesRule!),
    enabled: open && !!clinicId && !!seriesRule,
  });

  const toggleRepeat = (on: boolean) => {
    setRepeat(on);
    if (on && weekdays.length === 0 && date) {
      setWeekdays([calendarWeekday(date)]);
    }
  };

  const onTypeChange = (typeId: string) => {
    setValue('appointmentTypeId', typeId);
    const type = appointmentTypes.find((t) => t.id === typeId);
    if (type) {
      setValue('durationMinutes', String(type.durationMinutes), { shouldValidate: true });
    }
    // Follows the type while it is blank or still the previous suggestion; a typed price stays.
    const value = getValues('value').trim();
    if (value === '' || value === moneyText(selectedType?.defaultPrice)) {
      setValue('value', moneyText(type?.defaultPrice), { shouldValidate: true });
    }
  };

  const onSubmit = async (data: AppointmentFormData) => {
    setSubmitError(null);
    if (repeat) {
      const planned = seriesPreview.data?.occurrences.filter((o) => o.status === 'scheduled') ?? [];
      if (!seriesRule || planned.length === 0) {
        setSubmitError('Nenhuma sessão cabe com esses dias e horário. Ajuste e confira a prévia.');
        return;
      }
      try {
        await seriesService.create(clinicId, {
          ...seriesRule,
          notes: data.notes || undefined,
          value: parseMoney(data.value) ?? undefined,
          expectedStarts: planned.map((o) => o.start),
        });
        toast.success(`${planned.length} sessões agendadas`);
        onSuccess();
        onClose();
      } catch (error) {
        setSubmitError(apiErrorMessage(error));
        // The agenda changed: show the fresh preview to confirm again.
        void queryClient.invalidateQueries({ queryKey: ['series-preview', clinicId] });
      }
      return;
    }
    const start = clinicInstant(data.date, data.startTime);
    const end = new Date(start.getTime() + data.durationMinutes * 60000);
    // On edit, an emptied field is sent as null so the API clears it.
    const empty = isEditing ? null : undefined;
    const payload = {
      patientId: data.patientId || empty,
      professionalId: data.professionalId,
      appointmentTypeId: data.appointmentTypeId || empty,
      startTime: start,
      endTime: end,
      notes: data.notes || empty,
      value: parseMoney(data.value) ?? empty,
    };
    try {
      if (isEditing && appointment) {
        await appointmentsService.update(clinicId, appointment.id, payload);
        toast.success('Agendamento atualizado');
      } else {
        await appointmentsService.create({ clinicId, ...payload });
        toast.success('Agendamento criado');
      }
      onSuccess();
      onClose();
    } catch (error) {
      // Shown inside the dialog: the page behind it is hidden from screen readers.
      setSubmitError(apiErrorMessage(error));
    }
  };

  const offeredTypes = appointmentTypes.filter((t) => t.isActive || t.id === appointmentTypeId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? 'Editar agendamento' : 'Novo agendamento'}
      description="Os horários livres já descontam feriados, bloqueios, ausências e vagas ocupadas."
      className="max-w-2xl"
    >
      <form id="appointment-form" onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-control border border-danger-200 bg-danger-50 px-3.5 py-3 text-sm text-danger-800 dark:border-danger-800 dark:bg-danger-950 dark:text-danger-200"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <Field label="Paciente" hint="Deixe em branco para reservar o horário de um contato ainda sem cadastro.">
          <PatientPicker id="patientId" clinicId={clinicId} value={patientField.value} onChange={patientField.onChange} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Profissional" required error={errors.professionalId?.message}>
            <Select id="professionalId" {...register('professionalId')}>
              <option value="">Selecione…</option>
              {professionals
                .filter((p) => (onlyProfessionalId ? p.id === onlyProfessionalId : p.isActive || p.id === professionalId))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {personName(p)} — {p.specialty}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Tipo de atendimento" hint={selectedType ? `Duração padrão: ${selectedType.durationMinutes} minutos` : undefined}>
            <Select id="appointmentTypeId" value={appointmentTypeId} onChange={(e) => onTypeChange(e.target.value)}>
              <option value="">Duração personalizada</option>
              {offeredTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Field label="Data" required error={errors.date?.message}>
            <Input id="date" type="date" {...register('date')} />
          </Field>
          <Field label="Horário" required error={errors.startTime?.message}>
            <Input id="startTime" type="time" step={300} {...register('startTime')} />
          </Field>
          <Field label="Duração (min)" required error={errors.durationMinutes?.message} className="col-span-2 sm:col-span-1">
            <Input id="durationMinutes" type="number" min={5} max={480} step={5} {...register('durationMinutes')} />
          </Field>
        </div>

        {!isEditing && (
          <label className="flex cursor-pointer items-center gap-3 rounded-card border border-line px-4 py-3 text-sm hover:bg-surface-muted">
            <input type="checkbox" className="size-4 accent-primary-700" checked={repeat} onChange={(e) => toggleRepeat(e.target.checked)} />
            <Repeat className="size-4 text-primary-600 dark:text-primary-400" aria-hidden="true" />
            <span>
              <span className="font-semibold text-fg">Repetir em pacote de sessões</span>
              <span className="block text-xs text-fg-subtle">Ex.: 10 sessões, segundas e quartas no mesmo horário.</span>
            </span>
          </label>
        )}

        {repeat ? (
          <section aria-labelledby="series-title" className="rounded-card border border-line bg-surface-muted/60 p-4">
            <h3 id="series-title" className="mb-3 flex items-center gap-2 text-sm font-semibold text-fg">
              <Repeat className="size-4 text-primary-600 dark:text-primary-400" aria-hidden="true" />
              Pacote a partir da data escolhida
            </h3>
            <SeriesPanel
              weekdays={weekdays}
              onWeekdaysChange={setWeekdays}
              sessions={sessions}
              onSessionsChange={setSessions}
              preview={seriesRule ? seriesPreview.data : undefined}
              isLoading={!!seriesRule && seriesPreview.isLoading}
              error={
                !professionalId
                  ? 'Escolha o profissional para ver a prévia.'
                  : !(sessions >= 1 && sessions <= 60)
                    ? 'Informe de 1 a 60 sessões.'
                    : seriesPreview.isError
                      ? apiErrorMessage(seriesPreview.error)
                      : undefined
              }
            />
          </section>
        ) : (
          <section aria-labelledby="free-slots-title" className="rounded-card border border-line bg-surface-muted/60 p-4">
            <h3 id="free-slots-title" className="mb-3 flex items-center gap-2 text-sm font-semibold text-fg">
              <Sparkles className="size-4 text-primary-600 dark:text-primary-400" aria-hidden="true" />
              Próximos horários livres
            </h3>
            <FreeSlotPicker
              clinicId={clinicId}
              professionalId={professionalId}
              // The API sizes slots only by active types.
              appointmentTypeId={selectedType?.isActive === false ? undefined : appointmentTypeId || undefined}
              durationMinutes={Number(durationMinutes) || undefined}
              from={date && date > today ? date : today}
              selectedStart={selectedStart}
              onPick={(slot) => {
                setValue('date', slot.date, { shouldValidate: true });
                setValue('startTime', slot.time, { shouldValidate: true });
              }}
            />
          </section>
        )}

        <Field
          label="Valor da sessão (R$)"
          error={errors.value?.message}
          hint={repeat ? 'Vale para cada sessão do pacote. Entra nos relatórios quando a sessão é realizada.' : 'Opcional. Entra nos relatórios quando a sessão é realizada.'}
        >
          <Input id="value" inputMode="decimal" autoComplete="off" placeholder="150,00" {...register('value')} />
        </Field>

        <Field label="Observações" error={errors.notes?.message}>
          <Textarea id="notes" rows={2} placeholder="Ex.: agendado pelo WhatsApp, trazer exames…" {...register('notes')} />
        </Field>

        <div className="flex justify-end gap-3 pt-1">
          <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" loading={isSubmitting} disabled={repeat && (!seriesRule || seriesPreview.isFetching)}>
            {isEditing
              ? 'Salvar alterações'
              : repeat && seriesPreview.data
                ? `Agendar ${seriesPreview.data.scheduled} sessões`
                : 'Agendar'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
