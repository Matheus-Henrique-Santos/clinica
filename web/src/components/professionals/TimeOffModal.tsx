import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';
import { Skeleton } from '../ui/Skeleton';
import { apiErrorMessage } from '../agenda/agendaModel';
import { scheduleService, type TimeOff } from '../../services/schedule.service';
import { toast } from '../../store/toastStore';
import type { Professional } from '../../types';
import { clinicDate } from '../../utils/datetime';
import { TimeOffFormModal } from './TimeOffFormModal';
import { conflictLink, conflictNotice, timeOffPeriod } from './timeOffModel';

export interface TimeOffModalProps {
  clinicId: string;
  /** Whose absences; closed when null. */
  professional: Professional | null;
  /** Owner, reception or the professional themselves; the API refuses the others. */
  mayManage: boolean;
  onClose: () => void;
}

export function TimeOffModal({ clinicId, professional, mayManage, onClose }: TimeOffModalProps) {
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [removing, setRemoving] = useState<TimeOff | null>(null);
  const [notice, setNotice] = useState<{ text: string; link: ReturnType<typeof conflictLink> } | null>(null);
  const professionalId = professional?.id ?? '';
  const today = clinicDate(new Date());

  const { data: entries, isLoading, isError, refetch } = useQuery({
    queryKey: ['time-off', clinicId, professionalId, today],
    queryFn: () => scheduleService.timeOff(clinicId, professionalId, today),
    enabled: !!professional,
  });

  /** The free hours of the agenda skip the absences. */
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['time-off', clinicId, professionalId] });
    queryClient.invalidateQueries({ queryKey: ['availability', clinicId] });
  };

  const remove = useMutation({
    mutationFn: (entry: TimeOff) => scheduleService.removeTimeOff(clinicId, professionalId, entry.id),
    onSuccess: () => {
      setNotice(null);
      toast.success('Ausência removida');
    },
    onError: (error) => toast.error('Erro ao remover', apiErrorMessage(error)),
    onSettled: () => {
      setRemoving(null);
      refresh();
    },
  });

  const close = () => {
    setNotice(null);
    onClose();
  };

  return (
    <>
      <Modal
        open={!!professional}
        onClose={close}
        title={`Ausências de ${professional?.firstName} ${professional?.lastName}`}
        description="Férias, cursos e folgas de hoje em diante. Nesses períodos a agenda não oferece horários."
      >
        <div className="space-y-4">
          {/* Always there, so that a screen reader announces the text when it arrives. The explicit
              aria-live keeps it exposed while the form above is still closing. */}
          <div role="status" aria-live="polite">
            {notice?.text && (
              <p className="rounded-control border border-warning-200 bg-warning-50 px-3.5 py-3 text-sm text-warning-800 dark:border-warning-800 dark:bg-warning-950 dark:text-warning-200">
                {notice.text}
                {notice.link && (
                  <>
                    {' '}
                    <Link
                      to={notice.link.href}
                      className="font-semibold underline underline-offset-2 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      {notice.link.label}
                    </Link>
                  </>
                )}
              </p>
            )}
          </div>
          {isLoading ? (
            <Skeleton className="h-16 w-full" aria-label="Carregando" />
          ) : isError && !entries ? (
            <div role="alert" className="flex items-center justify-between gap-3 text-sm text-danger-600 dark:text-danger-400">
              Erro ao carregar as ausências.
              <Button variant="outline" size="sm" onClick={() => refetch()}>
                Tentar de novo
              </Button>
            </div>
          ) : entries?.length === 0 ? (
            <EmptyState icon={CalendarOff} title="Nenhuma ausência marcada" description="A agenda segue a jornada normal." />
          ) : (
            <ul className="divide-y divide-line">
              {entries?.map((entry) => (
                <li key={entry.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="break-words font-medium text-fg">{entry.reason}</p>
                    <p className="text-sm text-fg-muted">{timeOffPeriod(entry)}</p>
                  </div>
                  {mayManage && (
                    <Button
                      variant="danger-soft"
                      size="sm"
                      onClick={() => setRemoving(entry)}
                      aria-label={`Remover ${entry.reason}, ${timeOffPeriod(entry)}`}
                    >
                      <Trash2 aria-hidden="true" />
                      Remover
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {mayManage && (
            <Button className="w-full" onClick={() => setFormOpen(true)}>
              <Plus aria-hidden="true" />
              Nova ausência
            </Button>
          )}
        </div>
      </Modal>

      <TimeOffFormModal
        open={formOpen}
        clinicId={clinicId}
        professionalId={professionalId}
        onClose={() => setFormOpen(false)}
        onSaved={(saved) => {
          setNotice({ text: conflictNotice(saved.conflictingAppointments, saved.reason), link: conflictLink(professionalId, saved) });
          toast.success('Ausência registrada');
          refresh();
        }}
      />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing)}
        title="Remover ausência"
        description={removing ? `${removing.reason}, ${timeOffPeriod(removing)}: a agenda volta a oferecer horários nesse período.` : undefined}
        confirmLabel="Remover"
        isLoading={remove.isPending}
      />
    </>
  );
}
