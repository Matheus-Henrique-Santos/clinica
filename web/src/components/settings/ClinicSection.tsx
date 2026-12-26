import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '../ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/Card';
import { Field } from '../ui/Field';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { Skeleton } from '../ui/Skeleton';
import { apiErrorMessage } from '../agenda/agendaModel';
import { useAuth } from '../../hooks/useAuth';
import { aiService } from '../../services/ai.service';
import { clinicsService } from '../../services/clinics.service';
import { toast } from '../../store/toastStore';
import type { Clinic } from '../../types';

/** The zones Brazil uses; the states whose clocks agree today share an entry. */
const TIME_ZONES: ReadonlyArray<[string, string]> = [
  ['America/Sao_Paulo', 'Brasília (UTC−3): Sul, Sudeste, Nordeste, DF, GO, TO, PA e AP'],
  ['America/Manaus', 'Amazonas (UTC−4): AM, RO e RR'],
  ['America/Cuiaba', 'Mato Grosso (UTC−4): MT e MS'],
  ['America/Rio_Branco', 'Acre (UTC−5): AC e oeste do AM'],
  ['America/Noronha', 'Fernando de Noronha (UTC−2)'],
];

const schema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da clínica'),
  email: z.union([z.string().trim().pipe(z.email('E-mail inválido')), z.literal('')]),
  phone: z.string().trim(),
  address: z.string().trim(),
  timeZone: z.string().min(1),
  observesOptionalHolidays: z.boolean(),
  aiEnabled: z.boolean(),
});

type FormData = z.infer<typeof schema>;

const valuesOf = (clinic: Clinic): FormData => ({
  name: clinic.name,
  email: clinic.email ?? '',
  phone: clinic.phone ?? '',
  address: clinic.address ?? '',
  timeZone: clinic.timeZone,
  observesOptionalHolidays: clinic.observesOptionalHolidays,
  aiEnabled: clinic.aiEnabled ?? false,
});

export function ClinicSection({ clinicId }: { clinicId: string }) {
  const { data: clinic, isError } = useQuery({
    queryKey: ['clinic', clinicId],
    queryFn: () => clinicsService.getById(clinicId),
    enabled: !!clinicId,
    // A refetch would throw away what is being typed.
    refetchOnWindowFocus: false,
  });

  return (
    <section aria-labelledby="clinic-title">
      <Card>
        <CardHeader>
          <CardTitle id="clinic-title">Dados da clínica</CardTitle>
          <CardDescription>O fuso e os pontos facultativos valem para a agenda inteira.</CardDescription>
        </CardHeader>
        <CardContent>
          {isError ? (
            <p className="text-sm text-danger-600 dark:text-danger-400">
              Erro ao carregar os dados da clínica. Tente novamente.
            </p>
          ) : clinic ? (
            <ClinicForm clinic={clinic} />
          ) : (
            <Skeleton className="h-64 w-full" aria-label="Carregando" />
          )}
        </CardContent>
      </Card>
    </section>
  );
}

function ClinicForm({ clinic }: { clinic: Clinic }) {
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormData>({ resolver: zodResolver(schema), defaultValues: valuesOf(clinic) });

  useEffect(() => reset(valuesOf(clinic)), [clinic, reset]);

  // Same key as the record screens, so saving here refreshes them too.
  const { data: aiStatus } = useQuery({
    queryKey: ['ai-status', clinic.id],
    queryFn: () => aiService.status(clinic.id),
    retry: false,
  });
  // Only a definite "no provider" warns; a failed check says nothing.
  const noProvider = aiStatus?.installed === false;
  const aiChecked = watch('aiEnabled');

  const onSubmit = async (data: FormData) => {
    try {
      const saved = await clinicsService.update(clinic.id, {
        ...data,
        email: data.email || null,
        phone: data.phone || null,
        address: data.address || null,
      });
      queryClient.setQueryData(['clinic', clinic.id], saved);
      // The profile carries the zone that every date on screen is shown in.
      if (data.timeZone !== clinic.timeZone) await refreshUser();
      await queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'clinic' });
      toast.success('Dados da clínica salvos');
    } catch (error) {
      toast.error('Erro ao salvar', apiErrorMessage(error));
    }
  };

  const known = TIME_ZONES.some(([zone]) => zone === clinic.timeZone);
  const zoneChanged = watch('timeZone') !== clinic.timeZone;

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nome da clínica" error={errors.name?.message} required>
          <Input {...register('name')} />
        </Field>
        <Field label="Telefone da clínica">
          <Input type="tel" {...register('phone')} />
        </Field>
        <Field label="E-mail da clínica" error={errors.email?.message}>
          <Input type="email" {...register('email')} />
        </Field>
        <Field label="Endereço">
          <Input {...register('address')} />
        </Field>
      </div>
      <Field
        label="Fuso horário"
        hint={
          zoneChanged
            ? 'As consultas já marcadas continuam no mesmo instante, mas aparecem no relógio do novo fuso.'
            : 'O relógio que a agenda, os lembretes e os relatórios seguem.'
        }
        className="sm:max-w-xl"
      >
        <Select {...register('timeZone')}>
          {!known && <option value={clinic.timeZone}>{clinic.timeZone}</option>}
          {TIME_ZONES.map(([zone, label]) => (
            <option key={zone} value={zone}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <label className="flex cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-primary-700" {...register('observesOptionalHolidays')} />
        <span>
          <span className="font-medium text-fg">Fechar no Carnaval e em Corpus Christi</span>
          <span className="block text-xs text-fg-subtle">
            São pontos facultativos. Os feriados nacionais já fecham a agenda sozinhos.
          </span>
        </span>
      </label>
      <label className="flex cursor-pointer items-start gap-3 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-primary-700"
          aria-describedby={noProvider && aiChecked ? 'ai-consent-help ai-provider-missing' : 'ai-consent-help'}
          {...register('aiEnabled')}
        />
        <span>
          <span className="font-medium text-fg">Usar o assistente de IA no prontuário</span>
          <span id="ai-consent-help" className="block text-xs text-fg-subtle">
            Trechos do prontuário vão ao provedor de IA desta instalação, e os termos tirados deles, ao PubMed quando
            se busca um artigo. O sistema troca por códigos o nome, o CPF, o telefone, o e-mail e a data de nascimento
            que reconhece no texto. Sobrenome sozinho, nome de parente ou data por extenso podem passar: evite
            escrevê-los. Quem pedir para ficar de fora é marcado na ficha do paciente.
            {clinic.aiEnabled && clinic.aiEnabledAt
              ? ` Ligado em ${new Date(clinic.aiEnabledAt).toLocaleDateString('pt-BR', { timeZone: clinic.timeZone })}.`
              : ''}
          </span>
          {noProvider && aiChecked && (
            <span
              id="ai-provider-missing"
              className="mt-1 block text-xs font-medium text-warning-800 dark:text-warning-200"
            >
              {clinic.aiEnabled ? 'Ligado, mas sem provedor configurado.' : 'Sem provedor configurado.'} Esta instalação
              ainda não tem um provedor de IA, então o assistente não aparece no prontuário até quem administra o
              servidor configurar um.
            </span>
          )}
        </span>
      </label>
      <div className="flex justify-end">
        <Button type="submit" variant="outline" loading={isSubmitting} disabled={!isDirty}>
          Salvar dados
        </Button>
      </div>
    </form>
  );
}
