import { useEffect, useId, useReducer, useState } from 'react';
import { Link } from 'react-router-dom';
import { Banknote, CalendarClock, ClipboardList, NotebookPen, ReceiptText, Repeat, Stethoscope, Undo2, UserRound } from 'lucide-react';
import { buttonVariants } from '../ui/buttonVariants';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { AppointmentStatus } from '../../types';
import type { Appointment } from '../../types';
import { apiErrorMessage, isMovable, statusLabels, statusTones } from './agendaModel';
import { downloadErrorMessage } from '../../services/reports.service';
import { formatClock, formatInstant } from '../../utils/datetime';
import { moneyText, parseMoney } from '../../utils/forms';

interface StatusAction {
  label: string;
  status: AppointmentStatus;
  variant: 'outline' | 'danger-soft';
}

/** Outcomes the API accepts only from the session's start. */
const OUTCOMES: readonly AppointmentStatus[] = [AppointmentStatus.COMPLETED, AppointmentStatus.NO_SHOW];

/** How long the API takes back a done or no-show after it was marked. */
export const OUTCOME_UNDO_MINUTES = 15;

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
  /** Takes back a done or no-show marked shortly before. */
  onUndoOutcome?: (appointment: Appointment) => Promise<void>;
  /** Package actions: this session and every later open one. */
  onCancelFollowing?: (appointment: Appointment) => Promise<void>;
  onRescheduleFollowing?: (appointment: Appointment, startTime: string) => Promise<void>;
  /** Downloads the receipt of a finished session (owner and reception only). */
  onDownloadReceipt?: (appointment: Appointment) => Promise<void>;
  /** Fills in the price a finished session was left without, which the receipt needs. */
  onSetValue?: (appointment: Appointment, value: number) => Promise<void>;
  /** Someone else's appointment, for who may only change their own. */
  readOnly?: boolean;
  /** Link to the patient's record (clinical roles only). */
  recordLink?: string;
}

/** setTimeout keeps delays in a signed 32-bit integer: longer ones fire at once. */
const MAX_TIMER_MS = 2_147_483_647;

/**
 * Re-renders when the session starts, so done and no-show show up in a dialog
 * opened before the start without reopening it. Cleared when it closes.
 */
function useRerenderAt(instant: number | null): void {
  const [, tick] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (instant == null) return undefined;
    const delay = instant - Date.now();
    if (delay <= 0) return undefined;
    const timer = setTimeout(tick, Math.min(delay, MAX_TIMER_MS));
    return () => clearTimeout(timer);
  });
}

function formatRange(appointment: Appointment): string {
  const day = formatInstant(appointment.startTime, { weekday: 'long', day: '2-digit', month: 'long' });
  return `${day}, ${formatClock(appointment.startTime)}–${formatClock(appointment.endTime)}`;
}

export function AppointmentDetailsModal({
  appointment,
  patientName,
  professionalName,
  onClose,
  onEdit,
  onChangeStatus,
  onUndoOutcome,
  onCancelFollowing,
  onRescheduleFollowing,
  onDownloadReceipt,
  onSetValue,
  readOnly = false,
  recordLink,
}: AppointmentDetailsModalProps) {
  const [pending, setPending] = useState<AppointmentStatus | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [seriesMode, setSeriesMode] = useState<'cancel' | 'move' | null>(null);
  const [newTime, setNewTime] = useState('');
  const [seriesBusy, setSeriesBusy] = useState(false);
  const [seriesError, setSeriesError] = useState<string | null>(null);

  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const waitNoticeId = useId();
  const undoNoticeId = useId();

  const startsAt = appointment ? new Date(appointment.startTime).getTime() : null;
  useRerenderAt(appointment && !readOnly && appointment.status === AppointmentStatus.CONFIRMED ? startsAt : null);
  // The undo button goes away when the window closes, without reopening.
  const undoUntil =
    appointment?.outcomeAt && OUTCOMES.includes(appointment.status)
      ? new Date(appointment.outcomeAt).getTime() + OUTCOME_UNDO_MINUTES * 60_000
      : null;
  useRerenderAt(!readOnly && onUndoOutcome ? undoUntil : null);

  const undoOutcome = async () => {
    if (!appointment || !onUndoOutcome) return;
    setUndoBusy(true);
    setStatusError(null);
    try {
      await onUndoOutcome(appointment);
    } catch (error) {
      setStatusError(apiErrorMessage(error));
    } finally {
      setUndoBusy(false);
    }
  };

  const downloadReceipt = async () => {
    if (!appointment || !onDownloadReceipt) return;
    setReceiptBusy(true);
    setReceiptError(null);
    try {
      await onDownloadReceipt(appointment);
    } catch (error) {
      setReceiptError(await downloadErrorMessage(error, 'Não foi possível gerar o recibo. Tente novamente.'));
    } finally {
      setReceiptBusy(false);
    }
  };

  const runSeries = async (action: () => Promise<void>) => {
    setSeriesBusy(true);
    setSeriesError(null);
    try {
      await action();
      setSeriesMode(null);
    } catch (error) {
      // Inside the dialog: a toast behind it would not be announced.
      setSeriesError(apiErrorMessage(error));
    } finally {
      setSeriesBusy(false);
    }
  };

  const run = async (status: AppointmentStatus) => {
    if (!appointment) return;
    setPending(status);
    setStatusError(null);
    try {
      await onChangeStatus(appointment, status);
      setConfirmCancel(false);
    } catch (error) {
      // Inside the dialog (a 409 included): a toast behind it would not be announced.
      setStatusError(apiErrorMessage(error));
    } finally {
      setPending(null);
    }
  };

  const close = () => {
    setConfirmCancel(false);
    setSeriesMode(null);
    setSeriesError(null);
    setReceiptError(null);
    setStatusError(null);
    setNewTime('');
    onClose();
  };

  if (!appointment) {
    return null;
  }

  const transitions = readOnly ? [] : (nextStatusActions[appointment.status] ?? []);
  const started = (startsAt ?? 0) <= Date.now();
  const actions = started ? transitions : transitions.filter((action) => !OUTCOMES.includes(action.status));
  const waitsForStart = actions.length < transitions.length;
  const open = !readOnly && isMovable(appointment.status);
  // Strictly before the deadline: the API refuses from the minute after it.
  const undoable = !readOnly && !!onUndoOutcome && undoUntil != null && Date.now() < undoUntil;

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
          {appointment.value != null && (
            <div className="flex items-start gap-3">
              <dt className="sr-only">Valor da sessão</dt>
              <Banknote className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
              <dd>R$ {moneyText(appointment.value)}</dd>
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

        {recordLink && appointment.patientId && appointment.status !== AppointmentStatus.CANCELLED && (
          <Link to={recordLink} className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
            <ClipboardList aria-hidden="true" />
            Prontuário e evolução
          </Link>
        )}

        {onDownloadReceipt && appointment.status === AppointmentStatus.COMPLETED && (
          <div className="space-y-2">
            {appointment.value && appointment.patientId ? (
              <Button variant="outline" size="sm" loading={receiptBusy} onClick={downloadReceipt}>
                <ReceiptText aria-hidden="true" />
                Baixar recibo
              </Button>
            ) : (
              <p className="text-sm text-fg-muted">
                Sem recibo: a sessão não tem {appointment.patientId ? 'valor informado' : 'paciente cadastrado'}.
              </p>
            )}
            {appointment.patientId && !appointment.value && onSetValue && (
              <SessionValueForm onSave={(value) => onSetValue(appointment, value)} />
            )}
            {receiptError && (
              <p role="alert" className="text-sm text-danger-700 dark:text-danger-300">
                {receiptError}
              </p>
            )}
          </div>
        )}

        {readOnly && isMovable(appointment.status) && (
          <p className="text-sm text-fg-muted">Só {professionalName}, a recepção ou o dono da clínica alteram este atendimento.</p>
        )}

        {appointment.seriesId && open && onCancelFollowing && onRescheduleFollowing && (
          <section aria-label="Pacote de sessões" className="rounded-control border border-line bg-surface-muted/60 p-3">
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-fg">
              <Repeat className="size-4 text-primary-600 dark:text-primary-400" aria-hidden="true" />
              Faz parte de um pacote de sessões
            </p>
            {seriesError && (
              <p role="alert" className="mb-2 text-sm text-danger-700 dark:text-danger-300">
                {seriesError}
              </p>
            )}
            {seriesMode === 'cancel' ? (
              <div className="space-y-2">
                <p className="text-sm text-danger-800 dark:text-danger-200">Cancelar esta sessão e todas as seguintes ainda em aberto?</p>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setSeriesMode(null)} disabled={seriesBusy}>
                    Voltar
                  </Button>
                  <Button variant="danger" size="sm" loading={seriesBusy} onClick={() => runSeries(() => onCancelFollowing(appointment))}>
                    Cancelar as seguintes
                  </Button>
                </div>
              </div>
            ) : seriesMode === 'move' ? (
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newTime) void runSeries(() => onRescheduleFollowing(appointment, newTime));
                }}
              >
                <div className="w-32">
                  <label htmlFor="series-new-time" className="mb-1 block text-xs font-medium text-fg-muted">
                    Novo horário
                  </label>
                  <Input id="series-new-time" type="time" step={300} required value={newTime} onChange={(e) => setNewTime(e.target.value)} />
                </div>
                <Button variant="ghost" size="sm" onClick={() => setSeriesMode(null)} disabled={seriesBusy}>
                  Voltar
                </Button>
                <Button type="submit" size="sm" loading={seriesBusy} disabled={!newTime}>
                  Remarcar as seguintes
                </Button>
              </form>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setSeriesMode('move')}>
                  Mudar horário desta e das seguintes
                </Button>
                <Button variant="danger-soft" size="sm" onClick={() => setSeriesMode('cancel')}>
                  Cancelar esta e as seguintes
                </Button>
              </div>
            )}
          </section>
        )}

        {undoable && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-surface-muted/60 p-3">
            <p id={undoNoticeId} className="text-sm text-fg-muted">
              Marcou por engano? Dá para desfazer até as {formatClock(new Date(undoUntil))}.
            </p>
            <Button variant="outline" size="sm" loading={undoBusy} aria-describedby={undoNoticeId} onClick={undoOutcome}>
              <Undo2 aria-hidden="true" />
              Desfazer
            </Button>
          </div>
        )}

        {statusError && (
          <p role="alert" className="text-sm text-danger-700 dark:text-danger-300">
            Não foi possível atualizar o status: {statusError}
          </p>
        )}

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
            <div
              role="group"
              aria-label="Ações do atendimento"
              aria-describedby={waitsForStart ? waitNoticeId : undefined}
              className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4"
            >
              {waitsForStart && (
                <p id={waitNoticeId} className="mr-auto basis-full text-sm text-fg-muted sm:basis-auto">
                  Realizado e falta a partir das {formatClock(appointment.startTime)} do dia da sessão.
                </p>
              )}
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

/** One field, saved on its own: a finished session is not edited any further. */
function SessionValueForm({ onSave }: { onSave: (value: number) => Promise<void> }) {
  const id = useId();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const value = parseMoney(text);
    if (!value || value > 99_999_999.99) {
      setError('Informe um valor como 150,00');
      document.getElementById(id)?.focus();
      return;
    }
    setSaving(true);
    try {
      await onSave(value);
    } catch (failure) {
      setError(apiErrorMessage(failure));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-fg-muted">
        Valor da sessão (R$)
      </label>
      <div className="flex items-center gap-2">
        <div className="w-32">
          <Input
            id={id}
            inputMode="decimal"
            placeholder="150,00"
            value={text}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => {
              setText(event.target.value);
              setError(null);
            }}
          />
        </div>
        <Button type="submit" variant="outline" size="sm" loading={saving}>
          Salvar valor
        </Button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-danger-700 dark:text-danger-300">
          {error}
        </p>
      )}
    </form>
  );
}
