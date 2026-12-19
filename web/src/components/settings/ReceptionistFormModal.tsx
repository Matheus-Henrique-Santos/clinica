import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { FormError } from '../ui/FormError';
import { Input } from '../ui/Input';
import { receptionistsService, type Receptionist } from '../../services/receptionists.service';
import { apiErrorMessage } from '../agenda/agendaModel';

const schema = z.object({
  firstName: z.string().trim().min(1, 'Informe o nome').max(80, 'Use até 80 letras'),
  lastName: z.string().trim().min(1, 'Informe o sobrenome').max(80, 'Use até 80 letras'),
  email: z.string().trim().pipe(z.email('E-mail inválido')),
});

type FormData = z.infer<typeof schema>;

export interface ReceptionistFormModalProps {
  open: boolean;
  clinicId: string;
  onClose: () => void;
  onCreated: (created: Receptionist & { tempPassword: string }) => void;
}

export function ReceptionistFormModal({ open, clinicId, onClose, onCreated }: ReceptionistFormModalProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (open) {
      setSubmitError(null);
      reset({ firstName: '', lastName: '', email: '' });
    }
  }, [open, reset]);

  const onSubmit = async (data: FormData) => {
    setSubmitError(null);
    try {
      const created = await receptionistsService.create(clinicId, data);
      onClose();
      onCreated(created);
    } catch (error) {
      setSubmitError(apiErrorMessage(error));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Novo acesso da recepção"
      description="A recepção cuida da agenda e dos pacientes. Não vê prontuários nem faturamento."
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <FormError message={submitError} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Nome" error={errors.firstName?.message} required>
            <Input autoComplete="off" {...register('firstName')} />
          </Field>
          <Field label="Sobrenome" error={errors.lastName?.message} required>
            <Input autoComplete="off" {...register('lastName')} />
          </Field>
        </div>
        <Field label="E-mail" hint="É com ele que a pessoa entra no sistema." error={errors.email?.message} required>
          <Input type="email" autoComplete="off" {...register('email')} />
        </Field>
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" loading={isSubmitting}>
            Criar acesso
          </Button>
        </div>
      </form>
    </Modal>
  );
}
