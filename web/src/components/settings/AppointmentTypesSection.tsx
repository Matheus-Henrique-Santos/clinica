import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardPlus, Pencil, Plus } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card, CardContent, CardDescription, CardTitle } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { Skeleton } from '../ui/Skeleton';
import { apiErrorMessage } from '../agenda/agendaModel';
import { scheduleService, type AppointmentType } from '../../services/schedule.service';
import { toast } from '../../store/toastStore';
import { moneyText } from '../../utils/forms';
import { AppointmentTypeFormModal } from './AppointmentTypeFormModal';

const summary = (type: AppointmentType) =>
  `${type.durationMinutes} min · ${type.defaultPrice === null ? 'sem valor padrão' : `R$ ${moneyText(type.defaultPrice)}`}`;

export function AppointmentTypesSection({ clinicId }: { clinicId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ['appointment-types', clinicId];
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AppointmentType | null>(null);

  const { data: types, isLoading, isError } = useQuery({
    queryKey,
    queryFn: () => scheduleService.appointmentTypes(clinicId),
    enabled: !!clinicId,
  });

  const toggle = useMutation({
    mutationFn: (type: AppointmentType) =>
      scheduleService.updateAppointmentType(clinicId, type.id, { isActive: !type.isActive }),
    onSuccess: (type) => toast.success(type.isActive ? 'Tipo de atendimento reativado' : 'Tipo de atendimento desativado'),
    onError: (error) => toast.error('Erro ao salvar tipo de atendimento', apiErrorMessage(error)),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  const openForm = (type: AppointmentType | null) => {
    setEditing(type);
    setFormOpen(true);
  };

  return (
    <section aria-labelledby="types-title">
      <Card>
        <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle id="types-title">Tipos de atendimento</CardTitle>
            <CardDescription className="mt-1">
              Definem a duração e o valor sugeridos ao agendar. Desativar tira da lista sem mexer no que já foi marcado.
            </CardDescription>
          </div>
          <Button variant="outline" onClick={() => openForm(null)}>
            <Plus aria-hidden="true" />
            Novo tipo
          </Button>
        </div>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-16 w-full" aria-label="Carregando" />
          ) : isError ? (
            <p className="text-sm text-danger-600 dark:text-danger-400">
              Erro ao carregar os tipos de atendimento. Tente novamente.
            </p>
          ) : types?.length === 0 ? (
            <EmptyState
              icon={ClipboardPlus}
              title="Nenhum tipo de atendimento"
              description="Cadastre avaliação, sessão, Pilates e o que mais a clínica oferece."
            />
          ) : (
            <ul className="divide-y divide-line">
              {types?.map((type) => (
                <li key={type.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-fg">
                      <span className="break-words">{type.name}</span>
                      {!type.isActive && <Badge>Desativado</Badge>}
                    </p>
                    <p className="text-sm text-fg-muted">{summary(type)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => openForm(type)} aria-label={`Editar ${type.name}`}>
                      <Pencil aria-hidden="true" />
                      Editar
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => toggle.mutate(type)}
                      disabled={toggle.isPending}
                      aria-label={`${type.isActive ? 'Desativar' : 'Reativar'} ${type.name}`}
                    >
                      {type.isActive ? 'Desativar' : 'Reativar'}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <AppointmentTypeFormModal
        open={formOpen}
        clinicId={clinicId}
        type={editing}
        onClose={() => setFormOpen(false)}
        onSaved={() => queryClient.invalidateQueries({ queryKey })}
      />
    </section>
  );
}
