import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { FormError } from '../ui/FormError';
import { Input } from '../ui/Input';
import { apiErrorMessage } from '../agenda/agendaModel';
import { scheduleService } from '../../services/schedule.service';
import { partOfDay, wholeDays } from './timeOffModel';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

const schema = z
  .object({
    allDay: z.boolean(),
    startDate: z.string().regex(DATE, 'Informe o dia'),
    endDate: z.union([z.string().regex(DATE, 'Data inválida'), z.literal('')]),
    startTime: z.string(),
    endTime: z.string(),
    reason: z.string().trim().min(1, 'Informe o motivo').max(120, 'Use até 120 letras'),
  })
  .superRefine((data, ctx) => {
    const refuse = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (data.allDay) {
      if (data.endDate && data.endDate < data.startDate) refuse('endDate', 'O último dia não pode ser antes do primeiro');
      return;
    }
    if (!TIME.test(data.startTime)) refuse('startTime', 'Informe a hora de saída');
    if (!TIME.test(data.endTime)) refuse('endTime', 'Informe a hora de volta');
    else if (data.endTime <= data.startTime) refuse('endTime', 'A volta deve ser depois da saída');
  })
  .transform(({ allDay, startDate, endDate, startTime, endTime, reason }) => ({
    ...(allDay ? wholeDays(startDate, endDate || startDate) : partOfDay(startDate, startTime, endTime)),
    reason,
  }))
  // The list shows what is still ahead: a finished absence would vanish on saving.
  .refine((data) => new Date(data.endsAt) > new Date(), { path: ['startDate'], message: 'Essa ausência já terminou' });

type FormInput = z.input<typeof schema>;
type FormData = z.output<typeof schema>;

const EMPTY: FormInput = { allDay: true, startDate: '', endDate: '', startTime: '', endTime: '', reason: '' };

export interface TimeOffFormModalProps {
  open: boolean;
  clinicId: string;
  professionalId: string;
  onClose: () => void;
  onSaved: (reason: string, conflictingAppointments: number) => void;
}

export function TimeOffFormModal({ open, clinicId, professionalId, onClose, onSaved }: TimeOffFormModalProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, FormData>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  useEffect(() => {
    if (open) {
      setSubmitError(null);
      reset(EMPTY);
    }
  }, [open, reset]);

  const allDay = watch('allDay');

  const onSubmit = async (data: FormData) => {
    setSubmitError(null);
    try {
      const saved = await scheduleService.createTimeOff(clinicId, professionalId, data);
      onSaved(saved.reason, saved.conflictingAppointments);
      onClose();
    } catch (error) {
      setSubmitError(apiErrorMessage(error));
    }
  };

  return (
    <Modal
      open={open}
      // The answer says which appointments are in the way: wait for it.
      onClose={() => !isSubmitting && onClose()}
      title="Nova ausência"
      description="A agenda deixa de oferecer horários nesse período. Consultas já marcadas não são canceladas."
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <FormError message={submitError} />
        <label className="flex cursor-pointer items-center gap-3 text-sm font-medium text-fg">
          <input type="checkbox" className="size-4 accent-primary-700" {...register('allDay')} />
          Dia inteiro
        </label>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={allDay ? 'Primeiro dia' : 'Dia'} error={errors.startDate?.message} required className={allDay ? '' : 'sm:col-span-2'}>
            <Input type="date" {...register('startDate', { deps: ['endDate'] })} />
          </Field>
          {allDay ? (
            <Field label="Último dia" hint="Em branco, só o primeiro dia." error={errors.endDate?.message}>
              <Input type="date" {...register('endDate', { deps: ['startDate'] })} />
            </Field>
          ) : (
            <>
              <Field label="Hora de saída" error={errors.startTime?.message} required>
                <Input type="time" {...register('startTime', { deps: ['endTime'] })} />
              </Field>
              <Field label="Hora de volta" error={errors.endTime?.message} required>
                <Input type="time" {...register('endTime', { deps: ['startDate'] })} />
              </Field>
            </>
          )}
        </div>
        <Field
          label="Motivo"
          hint="Toda a equipe vê o motivo. Prefira “Férias” ou “Licença”, sem detalhes de saúde."
          error={errors.reason?.message}
          required
        >
          <Input placeholder="Férias" autoComplete="off" {...register('reason')} />
        </Field>
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" loading={isSubmitting}>
            Salvar
          </Button>
        </div>
      </form>
    </Modal>
  );
}
