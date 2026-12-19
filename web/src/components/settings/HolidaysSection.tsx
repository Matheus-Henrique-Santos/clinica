import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card, CardContent, CardDescription, CardTitle } from '../ui/Card';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import { Skeleton } from '../ui/Skeleton';
import { apiErrorMessage } from '../agenda/agendaModel';
import { scheduleService, type ClinicHoliday } from '../../services/schedule.service';
import { toast } from '../../store/toastStore';
import { clinicDate } from '../../utils/datetime';
import { HolidayFormModal } from './HolidayFormModal';
import { byRelevance, HOLIDAY_LABELS, holidayPeriod, isPast } from './holidayModel';

export function HolidaysSection({ clinicId }: { clinicId: string }) {
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ClinicHoliday | null>(null);
  const [removing, setRemoving] = useState<ClinicHoliday | null>(null);
  const today = clinicDate(new Date());

  const { data: holidays, isLoading, isError } = useQuery({
    queryKey: ['holidays', clinicId, 'custom'],
    queryFn: () => scheduleService.clinicHolidays(clinicId),
    enabled: !!clinicId,
  });

  /** The agenda paints these days and the free hours skip them. */
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['holidays', clinicId] });
    queryClient.invalidateQueries({ queryKey: ['availability', clinicId] });
  };

  const remove = useMutation({
    mutationFn: (holiday: ClinicHoliday) => scheduleService.removeClinicHoliday(clinicId, holiday.id),
    onSuccess: () => toast.success('Dia fechado removido'),
    onError: (error) => toast.error('Erro ao remover', apiErrorMessage(error)),
    onSettled: () => {
      setRemoving(null);
      refresh();
    },
  });

  const openForm = (holiday: ClinicHoliday | null) => {
    setEditing(holiday);
    setFormOpen(true);
  };

  return (
    <section aria-labelledby="holidays-title">
      <Card>
        <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle id="holidays-title">Feriados locais e dias fechados</CardTitle>
            <CardDescription className="mt-1">
              Feriado da cidade ou do estado, recesso, reforma. Os feriados nacionais já estão na agenda.
            </CardDescription>
          </div>
          <Button variant="outline" onClick={() => openForm(null)}>
            <Plus aria-hidden="true" />
            Novo dia fechado
          </Button>
        </div>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-16 w-full" aria-label="Carregando" />
          ) : isError ? (
            <p className="text-sm text-danger-600 dark:text-danger-400">Erro ao carregar os dias fechados. Tente novamente.</p>
          ) : holidays?.length === 0 ? (
            <EmptyState
              icon={CalendarOff}
              title="Nenhum dia fechado cadastrado"
              description="Por enquanto, só o calendário nacional fecha a agenda."
            />
          ) : (
            <ul className="divide-y divide-line">
              {byRelevance(holidays ?? [], today).map((holiday) => (
                <li key={holiday.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-fg">
                      <span className="break-words">{holiday.name}</span>
                      {isPast(holiday, today) && <Badge>Já passou</Badge>}
                    </p>
                    <p className="text-sm text-fg-muted">
                      {holidayPeriod(holiday)} · {HOLIDAY_LABELS[holiday.type]}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => openForm(holiday)} aria-label={`Editar ${holiday.name}`}>
                      <Pencil aria-hidden="true" />
                      Editar
                    </Button>
                    <Button
                      variant="danger-soft"
                      size="sm"
                      onClick={() => setRemoving(holiday)}
                      aria-label={`Remover ${holiday.name}`}
                    >
                      <Trash2 aria-hidden="true" />
                      Remover
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <HolidayFormModal
        open={formOpen}
        clinicId={clinicId}
        holiday={editing}
        onClose={() => setFormOpen(false)}
        onSaved={refresh}
      />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing)}
        title="Remover dia fechado"
        description={`${removing?.name}: a agenda volta a oferecer horários nesse período.`}
        confirmLabel="Remover"
        isLoading={remove.isPending}
      />
    </section>
  );
}
