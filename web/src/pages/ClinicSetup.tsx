import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2, Info } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { FormError } from '../components/ui/FormError';
import { Skeleton } from '../components/ui/Skeleton';
import { Input } from '../components/ui/Input';
import { Field } from '../components/ui/Field';
import { clinicsService, type ClosedClinicNotice } from '../services/clinics.service';
import { apiErrorMessage } from '../components/agenda/agendaModel';
import { formatInstant } from '../utils/datetime';
import { useAuth } from '../hooks/useAuth';
import { toast } from '../store/toastStore';
import { withoutBlanks } from '../utils/forms';

const clinicSchema = z.object({
  name: z.string().min(1, 'Nome obrigatório'),
  email: z.union([z.string().email('Email inválido'), z.literal('')]).optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
});

type ClinicFormData = z.infer<typeof clinicSchema>;

/** "27/01/2027 às 15:00", on the clock of the session (São Paulo without a clinic). */
const day = (instant: string) => formatInstant(instant, { dateStyle: 'short' });
const dayAndTime = (instant: string) =>
  `${day(instant)} às ${formatInstant(instant, { hour: '2-digit', minute: '2-digit' })}`;

/**
 * Why someone has no clinic: the one they were in was closed. Its owner can
 * reopen it from here while the 30 days last.
 */
function ClosedClinicNotices() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();
  const [reopening, setReopening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: notices = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['clinics', 'closed'],
    queryFn: clinicsService.closed,
  });

  const reopen = async (notice: ClosedClinicNotice) => {
    setError(null);
    setReopening(notice.id);
    try {
      const { restored, notRestored } = await clinicsService.reopen(notice.id);
      await refreshUser();
      const team =
        restored === 0
          ? 'Ninguém da equipe voltou junto.'
          : restored === 1
            ? '1 pessoa da equipe voltou com o mesmo acesso.'
            : `${restored} pessoas da equipe voltaram com o mesmo acesso.`;
      const away =
        notRestored === 0
          ? ''
          : notRestored === 1
            ? ' 1 pessoa não pôde voltar.'
            : ` ${notRestored} pessoas não puderam voltar.`;
      navigate('/dashboard', { replace: true });
      // After leaving: this screen would ask again and lose the notice first.
      queryClient.clear();
      toast.success('Clínica reaberta', `${notice.name}: ${team}${away}`);
    } catch (err) {
      setError(apiErrorMessage(err));
      setReopening(null);
    }
  };

  if (isLoading) {
    return (
      <div role="status" aria-label="Carregando">
        <Skeleton className="h-24 w-full rounded-panel" />
      </div>
    );
  }
  if (isError) {
    return (
      <div role="alert" className="space-y-2 rounded-panel border border-line bg-surface p-4 text-sm text-fg-muted">
        <p>Não deu para conferir se alguma clínica sua foi encerrada.</p>
        <Button size="sm" variant="outline" onClick={() => refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  if (notices.length === 0) return null;
  return (
    <section aria-labelledby="closed-clinics-title" className="space-y-3">
      <h2 id="closed-clinics-title" className="sr-only">
        Clínicas encerradas
      </h2>
      <FormError message={error} />
      {notices.map((notice) => (
        <div
          key={notice.id}
          className="flex gap-3 rounded-panel border border-warning-200 bg-warning-50 p-4 text-sm text-warning-900 dark:border-warning-800 dark:bg-warning-950 dark:text-warning-100"
        >
          <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 space-y-2">
            {notice.canReopen ? (
              <>
                <p>
                  Você encerrou a clínica <strong>{notice.name}</strong> em {day(notice.closedAt)}. Dá para reabri-la até{' '}
                  {dayAndTime(notice.reopenUntil)}, com a equipe que não foi para outra clínica. Se criar outra clínica
                  abaixo, esta não pode mais ser reaberta.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Reabrir clínica ${notice.name}`}
                  loading={reopening === notice.id}
                  disabled={reopening !== null}
                  onClick={() => reopen(notice)}
                >
                  Reabrir clínica
                </Button>
              </>
            ) : (
              <p>
                A clínica <strong>{notice.name}</strong> foi encerrada por quem a administra em {day(notice.closedAt)}, e
                o seu acesso a ela terminou. Se ela for reaberta até {dayAndTime(notice.reopenUntil)}, o acesso volta
                sozinho, desde que você não entre em outra clínica antes.
              </p>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}

export function ClinicSetupPage() {
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ClinicFormData>({
    resolver: zodResolver(clinicSchema),
  });

  const onSubmit = async (data: ClinicFormData) => {
    try {
      setError(null);
      await clinicsService.create(withoutBlanks(data));
      await refreshUser();
      toast.success('Clínica criada com sucesso!');
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.response?.data?.message?.toString() || 'Erro ao criar clínica');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas bg-[radial-gradient(60rem_30rem_at_top,var(--color-primary-100),transparent)] px-4 py-10 dark:bg-[radial-gradient(60rem_30rem_at_top,var(--color-primary-950),transparent)]">
      <div className="w-full max-w-md space-y-4">
      <ClosedClinicNotices />
      <Card className="w-full rounded-panel shadow-overlay">
        <CardHeader>
          <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-2xl bg-primary-50 text-primary-700 dark:bg-primary-950 dark:text-primary-300">
            <Building2 className="size-6" aria-hidden="true" />
          </div>
          <CardTitle className="text-center">Crie sua clínica</CardTitle>
          <p className="text-center text-sm text-fg-subtle mt-2">
            Só o nome é obrigatório — o restante você pode completar depois.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {error && (
              <div role="alert" className="rounded-control border border-danger-200 bg-danger-50 p-3 text-sm text-danger-700 dark:bg-danger-950 dark:border-danger-800 dark:text-danger-200">
                {error}
              </div>
            )}

            <Field label="Nome da clínica" error={errors.name?.message}>
              <Input id="name" placeholder="Clínica controlador_agendas" {...register('name')} />
            </Field>

            <Field label="Email" error={errors.email?.message}>
              <Input id="email" type="email" {...register('email')} />
            </Field>

            <Field label="Telefone">
              <Input id="phone" {...register('phone')} />
            </Field>

            <Field label="Endereço">
              <Input id="address" {...register('address')} />
            </Field>

            <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
              {isSubmitting ? 'Criando...' : 'Criar clínica'}
            </Button>
          </form>
        </CardContent>
      </Card>
      </div>
    </div>
  );
}
