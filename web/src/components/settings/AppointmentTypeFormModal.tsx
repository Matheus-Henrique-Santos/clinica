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
import { scheduleService, type AppointmentType } from '../../services/schedule.service';
import { toast } from '../../store/toastStore';
import { moneyText, parseMoney } from '../../utils/forms';

const schema = z.object({
  name: z.string().trim().min(1, 'Informe o nome').max(80, 'Use até 80 letras'),
  durationMinutes: z.coerce
    .number<string>({ message: 'Informe os minutos' })
    .min(5, 'Mínimo de 5 minutos')
    .max(480, 'Máximo de 8 horas')
    .multipleOf(5, 'Use de 5 em 5 minutos'),
  defaultPrice: z.string().refine((text) => {
    const amount = parseMoney(text);
    return amount === null || amount <= 99_999_999.99;
  }, 'Informe um valor como 150,00'),
});

type FormInput = z.input<typeof schema>;
type FormData = z.output<typeof schema>;

export interface AppointmentTypeFormModalProps {
  open: boolean;
  clinicId: string;
  /** The type being edited; a new one when null. */
  type: AppointmentType | null;
  onClose: () => void;
  onSaved: () => void;
}

export function AppointmentTypeFormModal({ open, clinicId, type, onClose, onSaved }: AppointmentTypeFormModalProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, FormData>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (open) {
      setSubmitError(null);
      reset({
        name: type?.name ?? '',
        durationMinutes: String(type?.durationMinutes ?? 50),
        defaultPrice: moneyText(type?.defaultPrice),
      });
    }
  }, [open, type, reset]);

  const onSubmit = async (data: FormData) => {
    setSubmitError(null);
    const payload = { ...data, defaultPrice: parseMoney(data.defaultPrice) };
    try {
      if (type) await scheduleService.updateAppointmentType(clinicId, type.id, payload);
      else await scheduleService.createAppointmentType(clinicId, payload);
      toast.success(type ? 'Tipo de atendimento atualizado' : 'Tipo de atendimento criado');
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
      title={type ? 'Editar tipo de atendimento' : 'Novo tipo de atendimento'}
      description="Ao escolher o tipo num agendamento, a duração e o valor já vêm preenchidos."
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <FormError message={submitError} />
        <Field label="Nome" error={errors.name?.message} required>
          <Input placeholder="Sessão de fisioterapia" autoComplete="off" {...register('name')} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Duração (min)" error={errors.durationMinutes?.message} required>
            <Input type="number" min={5} max={480} step={5} {...register('durationMinutes')} />
          </Field>
          <Field label="Valor padrão (R$)" hint="Opcional." error={errors.defaultPrice?.message}>
            <Input inputMode="decimal" placeholder="150,00" autoComplete="off" {...register('defaultPrice')} />
          </Field>
        </div>
        {type && (
          <p className="text-xs text-fg-subtle">O que já está agendado mantém a duração e o valor com que foi marcado.</p>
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
