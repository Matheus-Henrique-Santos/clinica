import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { SlidersHorizontal } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { cn } from '../../utils/cn';
import { Input } from '../ui/Input';
import { Label } from '../ui/Label';
import { Field } from '../ui/Field';
import { FormError } from '../ui/FormError';
import { apiErrorMessage } from '../agenda/agendaModel';
import { professionalsService } from '../../services/professionals.service';
import type { Credentials } from '../ui/TempPasswordModal';
import { toast } from '../../store/toastStore';
import type { Professional } from '../../types';
import type { WorkScheduleEntry } from '../../services/professionals.service';

const WEEK_DAYS: { value: string; label: string }[] = [
  { value: 'monday', label: 'Seg' },
  { value: 'tuesday', label: 'Ter' },
  { value: 'wednesday', label: 'Qua' },
  { value: 'thursday', label: 'Qui' },
  { value: 'friday', label: 'Sex' },
  { value: 'saturday', label: 'Sáb' },
  { value: 'sunday', label: 'Dom' },
];

const DEFAULT_WORK_DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

const professionalSchema = z.object({
  firstName: z.string().min(1, 'Nome obrigatório'),
  lastName: z.string().min(1, 'Sobrenome obrigatório'),
  email: z.string().email('Email inválido'),
  specialty: z.string().min(1, 'Especialidade obrigatória'),
  licenseNumber: z.string().optional(),
  phone: z.string().optional(),
  workStartTime: z.string().optional(),
  workEndTime: z.string().optional(),
  maxConcurrentAppointments: z.coerce
    .number({ message: 'Informe um número' })
    .int('Use um número inteiro')
    .min(1, 'Mínimo 1')
    .max(20, 'Máximo 20'),
});

type ProfessionalFormInput = z.input<typeof professionalSchema>;
type ProfessionalFormData = z.output<typeof professionalSchema>;

export interface ProfessionalFormModalProps {
  open: boolean;
  onClose: () => void;
  clinicId: string;
  professional?: Professional | null;
  onSuccess: () => void;
  /** The password of a login created now, which the API tells only once. */
  onPassword: (credentials: Credentials) => void;
}

export function ProfessionalFormModal({ open, onClose, clinicId, professional, onSuccess, onPassword }: ProfessionalFormModalProps) {
  const isEditing = !!professional;
  const [workDays, setWorkDays] = useState<string[]>(DEFAULT_WORK_DAYS);
  const [customizeSchedule, setCustomizeSchedule] = useState(false);
  const [perDaySchedule, setPerDaySchedule] = useState<Record<string, WorkScheduleEntry>>({});

  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ProfessionalFormInput, unknown, ProfessionalFormData>({
    resolver: zodResolver(professionalSchema),
  });

  const globalStart = watch('workStartTime') || '08:00';
  const globalEnd = watch('workEndTime') || '18:00';

  useEffect(() => {
    if (open) {
      setSubmitError(null);
      const days = professional?.workDays?.length ? professional.workDays : DEFAULT_WORK_DAYS;
      setWorkDays(days);
      setCustomizeSchedule(!!professional?.workSchedule && Object.keys(professional.workSchedule).length > 0);
      setPerDaySchedule(professional?.workSchedule || {});
      reset(
        professional
          ? {
              firstName: professional.firstName,
              lastName: professional.lastName,
              email: professional.email || '',
              specialty: professional.specialty,
              licenseNumber: professional.licenseNumber || '',
              phone: professional.phone || '',
              workStartTime: professional.workStartTime || '',
              workEndTime: professional.workEndTime || '',
              maxConcurrentAppointments: professional.maxConcurrentAppointments ?? 1,
            }
          : {
              firstName: '',
              lastName: '',
              email: '',
              specialty: '',
              licenseNumber: '',
              phone: '',
              workStartTime: '08:00',
              workEndTime: '18:00',
              maxConcurrentAppointments: 1,
            }
      );
    }
  }, [open, professional, reset]);

  const toggleWorkDay = (day: string) => {
    setWorkDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  const updateDaySchedule = (day: string, field: 'start' | 'end', value: string) => {
    setPerDaySchedule((prev) => ({
      ...prev,
      [day]: {
        start: prev[day]?.start || globalStart,
        end: prev[day]?.end || globalEnd,
        [field]: value,
      },
    }));
  };

  const onSubmit = async (data: ProfessionalFormData) => {
    setSubmitError(null);
    const workSchedule = customizeSchedule
      ? Object.fromEntries(
          workDays.map((day) => [
            day,
            perDaySchedule[day] || { start: globalStart, end: globalEnd },
          ])
        )
      : undefined;

    try {
      if (isEditing && professional) {
        await professionalsService.update(clinicId, professional.id, { ...data, workDays, workSchedule: workSchedule || null } as any);
        toast.success('Profissional atualizado com sucesso');
      } else {
        const result = await professionalsService.create(clinicId, {
          ...data,
          workDays,
          workSchedule,
        });
        if (result.tempPassword) {
          onPassword({
            name: `${result.firstName} ${result.lastName}`,
            email: result.email ?? data.email,
            tempPassword: result.tempPassword,
          });
        } else {
          toast.success('Profissional criado com sucesso', 'A pessoa já é da equipe e entra com a senha de sempre.');
        }
      }
      onSuccess();
      onClose();
    } catch (error) {
      setSubmitError(apiErrorMessage(error));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? 'Editar Profissional' : 'Novo Profissional'}
      description={
        isEditing
          ? undefined
          : 'Criamos um acesso e mostramos a senha para você entregar. Quem já é da equipe (ex.: você mesma, se for autônoma) continua com a senha que tem.'
      }
      className="max-w-2xl"
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <FormError message={submitError} />
        <div className="grid grid-cols-2 gap-4">
          <Field label="Nome" error={errors.firstName?.message}>
            <Input id="firstName" {...register('firstName')} />
          </Field>
          <Field label="Sobrenome" error={errors.lastName?.message}>
            <Input id="lastName" {...register('lastName')} />
          </Field>
        </div>

        <Field
          label="Email"
          hint={isEditing ? 'Muda só o contato. O acesso continua com o email do primeiro cadastro.' : undefined}
          error={errors.email?.message}
        >
          <Input id="email" type="email" {...register('email')} />
        </Field>

        <Field label="Especialidade" error={errors.specialty?.message}>
          <Input id="specialty" placeholder="Fisioterapia Ortopédica" {...register('specialty')} />
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Registro (CREFITO)">
            <Input id="licenseNumber" {...register('licenseNumber')} />
          </Field>
          <Field label="Telefone">
            <Input id="phone" {...register('phone')} />
          </Field>
        </div>

        <Field
          label="Atendimentos simultâneos"
          hint="Quantos pacientes este profissional atende no mesmo horário (ex.: 3 no Pilates em grupo). Use 1 para não sobrepor."
          error={errors.maxConcurrentAppointments?.message}
          className="max-w-xs"
        >
          <Input type="number" min={1} max={20} step={1} {...register('maxConcurrentAppointments')} />
        </Field>

        <div className="space-y-2">
          <Label>Dias de Trabalho</Label>
          <div className="flex flex-wrap gap-2">
            {WEEK_DAYS.map((day) => (
              <button
                key={day.value}
                type="button"
                onClick={() => toggleWorkDay(day.value)}
                aria-pressed={workDays.includes(day.value)}
                className={cn(
                  'rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus',
                  workDays.includes(day.value)
                    ? 'border-primary-700 bg-primary-700 text-white dark:border-primary-500 dark:bg-primary-500 dark:text-primary-950'
                    : 'border-line bg-surface text-fg-muted hover:bg-surface-muted',
                )}
              >
                {day.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Início do Expediente">
            <Input id="workStartTime" type="time" {...register('workStartTime')} disabled={customizeSchedule} />
          </Field>
          <Field label="Fim do Expediente">
            <Input id="workEndTime" type="time" {...register('workEndTime')} disabled={customizeSchedule} />
          </Field>
        </div>

        <button
          type="button"
          onClick={() => setCustomizeSchedule((v) => !v)}
          className="flex items-center gap-2 text-sm font-medium text-primary-700 dark:text-primary-400 hover:underline"
        >
          <SlidersHorizontal className="h-4 w-4" />
          {customizeSchedule ? 'Usar mesmo horário todos os dias' : 'Personalizar horário por dia'}
        </button>

        {customizeSchedule && (
          <div className="space-y-2 rounded-md border border-line p-3">
            {workDays.length === 0 ? (
              <p className="text-sm text-fg-subtle">Selecione ao menos um dia de trabalho acima.</p>
            ) : (
              workDays.map((day) => {
                const dayLabel = WEEK_DAYS.find((d) => d.value === day)?.label || day;
                const schedule = perDaySchedule[day] || { start: globalStart, end: globalEnd };
                return (
                  <div key={day} className="flex items-center gap-3">
                    <span className="w-10 text-sm font-medium text-fg-muted">{dayLabel}</span>
                    <Input
                      type="time"
                      value={schedule.start}
                      onChange={(e) => updateDaySchedule(day, 'start', e.target.value)}
                      className="flex-1"
                    />
                    <span className="text-fg-subtle">até</span>
                    <Input
                      type="time"
                      value={schedule.end}
                      onChange={(e) => updateDaySchedule(day, 'end', e.target.value)}
                      className="flex-1"
                    />
                  </div>
                );
              })
            )}
          </div>
        )}

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Salvando...' : 'Salvar'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
