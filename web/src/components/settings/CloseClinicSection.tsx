import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/Card';
import { Field } from '../ui/Field';
import { FormError } from '../ui/FormError';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { apiErrorMessage } from '../agenda/agendaModel';
import { useAuth } from '../../hooks/useAuth';
import { clinicsService } from '../../services/clinics.service';
import { toast } from '../../store/toastStore';
import { sameClinicName } from './closeClinicModel';


interface FormData {
  name: string;
  password: string;
}

/**
 * The owner's danger zone: closing the clinic, explained before it is asked.
 * Confirmed by typing the clinic's name and the owner's password.
 */
export function CloseClinicSection({ clinicId }: { clinicId: string }) {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  // Same key as the clinic's data above: no second request.
  const { data: clinic } = useQuery({
    queryKey: ['clinic', clinicId],
    queryFn: () => clinicsService.getById(clinicId),
    enabled: !!clinicId,
    refetchOnWindowFocus: false,
  });

  // Only who opened it: the API answers 404 to the other owners.
  if (!clinic || clinic.ownerUserId !== user?.id) return null;

  return (
    <section aria-labelledby="close-clinic-title">
      <Card className="border-danger-200 dark:border-danger-800">
        <CardHeader>
          <CardTitle id="close-clinic-title" className="flex items-center gap-2 text-danger-700 dark:text-danger-300">
            <AlertTriangle className="size-5" aria-hidden="true" />
            Encerrar clínica
          </CardTitle>
          <CardDescription>Só você, que abriu a clínica, vê esta opção.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-fg-muted">
            <li>Toda a equipe (profissionais e recepção) perde o acesso na hora, e os lembretes param.</li>
            <li>
              Não dá para encerrar com consultas marcadas: cancele na{' '}
              <Link to="/appointments" className="font-medium text-primary-700 underline underline-offset-2 dark:text-primary-300">
                agenda
              </Link>{' '}
              as que ainda vão acontecer.
            </li>
            <li>Prontuários e evoluções continuam guardados pelo prazo que a lei exige: encerrar não apaga nada.</li>
            <li>
              Antes, exporte o que precisar em{' '}
              <Link to="/reports" className="font-medium text-primary-700 underline underline-offset-2 dark:text-primary-300">
                Relatórios
              </Link>
              : depois de encerrada, ninguém da equipe abre mais os dados.
            </li>
            <li>Você pode reabrir a clínica em até 30 dias, e a equipe que não foi para outra clínica volta com o mesmo acesso.</li>
          </ul>
          <Button variant="danger-soft" onClick={() => setOpen(true)}>
            Encerrar clínica…
          </Button>
        </CardContent>
      </Card>
      <CloseClinicDialog open={open} clinicId={clinic.id} clinicName={clinic.name} onClose={() => setOpen(false)} />
    </section>
  );
}

interface CloseClinicDialogProps {
  open: boolean;
  clinicId: string;
  clinicName: string;
  onClose: () => void;
}

function CloseClinicDialog({ open, clinicId, clinicName, onClose }: CloseClinicDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ defaultValues: { name: '', password: '' } });

  useEffect(() => {
    if (open) {
      setSubmitError(null);
      reset({ name: '', password: '' });
    }
  }, [open, reset]);

  const onSubmit = async (data: FormData) => {
    setSubmitError(null);
    try {
      await clinicsService.close(clinicId, data);
    } catch (error) {
      const code = (error as { response?: { data?: { code?: string } } })?.response?.data?.code;
      if (code === 'wrong_password') {
        resetField('password');
        setError('password', { message: 'A senha não confere' }, { shouldFocus: true });
      } else {
        setSubmitError(apiErrorMessage(error));
      }
      return;
    }
    onClose();
    await refreshUser();
    navigate('/clinic/setup', { replace: true });
    // After leaving: the screens still mounted would ask again for a closed clinic.
    queryClient.clear();
    toast.success('Clínica encerrada', 'Você pode reabri-la em até 30 dias.');
  };

  const nameField = register('name', {
    validate: (value) => sameClinicName(value, clinicName) || `O nome não confere. Digite “${clinicName}”.`,
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Encerrar a clínica?"
      persistent={isSubmitting}
      initialFocus={nameInput}
      description="A equipe perde o acesso na hora. Você pode reabrir em até 30 dias."
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <FormError message={submitError} />
        <Field
          label="Nome da clínica"
          hint={`Digite “${clinicName}” para confirmar.`}
          error={errors.name?.message}
          required
        >
          <Input
            autoComplete="off"
            spellCheck={false}
            {...nameField}
            ref={(element) => {
              nameField.ref(element);
              nameInput.current = element;
            }}
          />
        </Field>
        <Field label="Sua senha" error={errors.password?.message} required>
          <Input
            type="password"
            autoComplete="current-password"
            {...register('password', { validate: (value) => value.length > 0 || 'Informe sua senha' })}
          />
        </Field>
        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" variant="danger" loading={isSubmitting}>
            Encerrar clínica
          </Button>
        </div>
      </form>
    </Modal>
  );
}
