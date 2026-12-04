import { useState } from 'react';
import { CalendarClock, NotebookPen, Stethoscope, UserRound } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { AppointmentStatus } from '../../types';
import type { Appointment } from '../../types';
import { isMovable, statusLabels, statusTones } from './agendaModel';

interface StatusAction {
  label: string;
  status: AppointmentStatus;
  variant: 'outline' | 'danger-soft';
}

/** Mirrors the transitions accepted by the API. */
const nextStatusActions: Partial<Record<AppointmentStatus, StatusAction[]>> = {
  [AppointmentStatus.PENDING]: [{ label: 'Confirmar', status: AppointmentStatus.CONFIRMED, variant: 'outline' }],
  [AppointmentStatus.CONFIRMED]: [
    { label: 'Marcar realizado', status: AppointmentStatus.COMPLETED, variant: 'outline' },
    { label: 'Faltou', status: AppointmentStatus.NO_SHOW, variant: 'danger-soft' },
  ],
};

export interface AppointmentDetailsModalProps {
  appointment: Appointment | null;
  patientName: string;
  professionalName: string;
  onClose: () => void;
  onEdit: (appointment: Appointment) => void;
  onChangeStatus: (appointment: Appointment, status: AppointmentStatus) => Promise<void>;
}

function formatRange(appointment: Appointment): string {
  const start = new Date(appointment.startTime);
  const end = new Date(appointment.endTime);
  const day = start.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
  const time = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${day}, ${time(start)}–${time(end)}`;
}

export function AppointmentDetailsModal({
  appointment,
  patientName,
  professionalName,
  onClose,
  onEdit,
  onChangeStatus,
}: AppointmentDetailsModalProps) {
  const [pending, setPending] = useState<AppointmentStatus | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const run = async (status: AppointmentStatus) => {
    if (!appointment) return;
    setPending(status);
    try {
      await onChangeStatus(appointment, status);
      setConfirmCancel(false);
    } finally {
      setPending(null);
    }
  };

  const close = () => {
    setConfirmCancel(false);
    onClose();
  };

  if (!appointment) {
    return null;
  }

  const actions = nextStatusActions[appointment.status] ?? [];
  const open = isMovable(appointment.status);

  return (
    <Modal open onClose={close} title={patientName} className="max-w-md">
      <div className="space-y-4">
        <Badge tone={statusTones[appointment.status]} dot>
          {statusLabels[appointment.status]}
        </Badge>
        <dl className="space-y-3 text-sm">
          <div className="flex items-start gap-3">
            <dt className="sr-only">Quando</dt>
            <CalendarClock className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
            <dd className="first-letter:uppercase">{formatRange(appointment)}</dd>
          </div>
          <div className="flex items-start gap-3">
            <dt className="sr-only">Profissional</dt>
            <Stethoscope className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
            <dd>{professionalName}</dd>
          </div>
          {!appointment.patientId && (
            <div className="flex items-start gap-3">
              <dt className="sr-only">Paciente</dt>
              <UserRound className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
              <dd className="text-warning-800 dark:text-warning-200">Paciente ainda não cadastrado</dd>
            </div>
          )}
          {appointment.notes && (
            <div className="flex items-start gap-3">
              <dt className="sr-only">Observações</dt>
              <NotebookPen className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
              <dd className="whitespace-pre-line text-fg-muted">{appointment.notes}</dd>
            </div>
          )}
        </dl>

        {confirmCancel ? (
          <div role="group" aria-label="Confirmar cancelamento" className="rounded-control border border-danger-200 bg-danger-50 p-3 dark:border-danger-800 dark:bg-danger-950">
            <p className="text-sm text-danger-800 dark:text-danger-200">Cancelar este agendamento libera o horário na agenda.</p>
            <div className="mt-3 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setConfirmCancel(false)} disabled={pending !== null}>
                Voltar
              </Button>
              <Button variant="danger" size="sm" loading={pending === AppointmentStatus.CANCELLED} onClick={() => run(AppointmentStatus.CANCELLED)}>
                Cancelar agendamento
              </Button>
            </div>
          </div>
        ) : (
          (open || actions.length > 0) && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
              {open && (
                <Button variant="danger-soft" size="sm" onClick={() => setConfirmCancel(true)} disabled={pending !== null}>
                  Cancelar
                </Button>
              )}
              {actions.map((action) => (
                <Button
                  key={action.status}
                  variant={action.variant}
                  size="sm"
                  loading={pending === action.status}
                  disabled={pending !== null && pending !== action.status}
                  onClick={() => run(action.status)}
                >
                  {action.label}
                </Button>
              ))}
              {open && (
                <Button size="sm" onClick={() => onEdit(appointment)} disabled={pending !== null}>
                  Editar
                </Button>
              )}
            </div>
          )
        )}
      </div>
    </Modal>
  );
}
