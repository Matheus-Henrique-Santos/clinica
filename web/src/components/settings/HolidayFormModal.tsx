import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { FormError } from '../ui/FormError';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { apiErrorMessage } from '../agenda/agendaModel';
import { scheduleService, type ClinicHoliday } from '../../services/schedule.service';
import { toast } from '../../store/toastStore';
import { HOLIDAY_LABELS } from './holidayModel';

const date = (message: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, message);

const schema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome').max(120, 'Use até 120 letras'),
    type: z.enum(['closure', 'municipal', 'state']),
    startDate: date('Informe o primeiro dia'),
    endDate: z.union([date('Data inválida'), z.literal('')]),
    recurringYearly: z.boolean(),
  })
  .transform((data) => {
    // A period cannot repeat: the field for it is not even on screen then.
    const recurringYearly = data.recurringYearly && data.type !== 'closure';
    return { ...data, recurringYearly, endDate: recurringYearly ? data.startDate : data.endDate || data.startDate };
  })
  .refine((data) => data.endDate >= data.startDate, {
    path: ['endDate'],
    message: 'O último dia não pode ser antes do primeiro',
  });

type FormInput = z.input<typeof schema>;
type FormData = z.output<typeof schema>;

export interface HolidayFormModalProps {
  open: boolean;
  clinicId: string;
  /** The entry being edited; a new one when null. */
  holiday: ClinicHoliday | null;
  onClose: () => void;
  onSaved: () => void;
}

export function HolidayFormModal({ open, clinicId, holiday, onClose, onSaved }: HolidayFormModalProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, FormData>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (open) {
      setSubmitError(null);
      reset({
        name: holiday?.name ?? '',
        type: holiday?.type ?? 'closure',
        startDate: holiday?.startDate ?? '',
        endDate: holiday && holiday.endDate !== holiday.startDate ? holiday.endDate : '',
        recurringYearly: holiday?.recurringYearly ?? false,
      });
    }
  }, [open, holiday, reset]);

  const mayRecur = watch('type') !== 'closure';
  const recurs = mayRecur && watch('recurringYearly');

  const onSubmit = async (data: FormData) => {
    setSubmitError(null);
    try {
      if (holiday) await scheduleService.updateClinicHoliday(clinicId, holiday.id, data);
      else await scheduleService.createClinicHoliday(clinicId, data);
      toast.success(holiday ? 'Dia fechado atualizado' : 'Dia fechado cadastrado');
      onSaved();
      onClose();
    } catch (error) {
      setSubmitError(apiErrorMessage(error));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={holiday ? 'Editar dia fechado' : 'Novo dia fechado'}
      description="A agenda deixa de oferecer horários nesses dias. Consultas já marcadas não são canceladas: confira a agenda."
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <FormError message={submitError} />
        <Field label="Nome" error={errors.name?.message} required>
          <Input placeholder="Recesso de fim de ano" autoComplete="off" {...register('name')} />
        </Field>
        <Field label="Motivo" required>
          <Select {...register('type')}>
            {Object.entries(HOLIDAY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={recurs ? 'Dia' : 'Primeiro dia'} error={errors.startDate?.message} required>
            <Input type="date" {...register('startDate', { deps: ['endDate'] })} />
          </Field>
          {!recurs && (
            <Field label="Último dia" hint="Em branco, fecha só no primeiro dia." error={errors.endDate?.message}>
              <Input type="date" {...register('endDate')} />
            </Field>
          )}
        </div>
        {mayRecur && (
          <label className="flex cursor-pointer items-center gap-3 text-sm font-medium text-fg">
            <input type="checkbox" className="size-4 accent-primary-700" {...register('recurringYearly')} />
            Repete todo ano na mesma data
          </label>
        )}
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
