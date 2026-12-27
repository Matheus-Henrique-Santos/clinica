import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import luxonPlugin from '@fullcalendar/luxon3';
import ptBrLocale from '@fullcalendar/core/locales/pt-br';
import type {
  DateSelectArg,
  DatesSetArg,
  DayCellContentArg,
  EventChangeArg,
  EventClickArg,
  EventContentArg,
} from '@fullcalendar/core';
import { Calendar, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Select } from '../components/ui/Select';
import { AppointmentFormModal, type AppointmentDraft } from '../components/appointments/AppointmentFormModal';
import { AppointmentDetailsModal } from '../components/agenda/AppointmentDetailsModal';
import { reschedule } from '../components/agenda/reschedule';
import {
  businessHoursOf,
  closedDays,
  freeSlotWindow,
  localDate,
  personName,
  professionalColorMap,
  readAgendaFocus,
  toAppointmentEvent,
  toFreeSlotEvents,
  toHolidayEvents,
  touchesClosedDay,
  visibleHours,
  type AppointmentEventProps,
  type VisibleRange,
} from '../components/agenda/agendaModel';
import { useAuth } from '../hooks/useAuth';
import { appointmentsService } from '../services/appointments.service';
import { professionalsService } from '../services/professionals.service';
import { scheduleService } from '../services/schedule.service';
import { downloadFile } from '../services/reports.service';
import { seriesService } from '../services/series.service';
import { toast } from '../store/toastStore';
import { AppointmentStatus, UserRole } from '../types';
import type { Appointment } from '../types';
import { cn } from '../utils/cn';
import { clinicTimeZone } from '../utils/datetime';

type AgendaView = 'timeGridDay' | 'timeGridWeek' | 'dayGridMonth' | 'listWeek';

const VIEWS: { id: AgendaView; label: string }[] = [
  { id: 'timeGridDay', label: 'Dia' },
  { id: 'timeGridWeek', label: 'Semana' },
  { id: 'dayGridMonth', label: 'Mês' },
  { id: 'listWeek', label: 'Lista' },
];

const SLOT_MINUTES = 30;

/** Roles that open the patient's record (reception does not). */
const CLINICAL_ROLES: readonly UserRole[] = [UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL];
/** Who the API lets issue receipts. */
const RECEIPT_ROLES: readonly UserRole[] = [UserRole.CLINIC_OWNER, UserRole.RECEPTIONIST];

const HIDDEN_BY_DEFAULT: ReadonlySet<AppointmentStatus> = new Set([AppointmentStatus.CANCELLED]);

function initialView(): AgendaView {
  return window.matchMedia('(max-width: 639px)').matches ? 'timeGridDay' : 'timeGridWeek';
}

function renderEvent(arg: EventContentArg) {
  const props = arg.event.extendedProps as Partial<AppointmentEventProps>;
  if (props.kind !== 'appointment') {
    // Background events: holidays carry a label, free slots do not.
    return arg.event.title ? <span className="fc-event-title">{arg.event.title}</span> : null;
  }
  if (arg.view.type === 'dayGridMonth') {
    return (
      <div className="flex min-w-0 items-center gap-1.5 overflow-hidden px-0.5">
        <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: arg.backgroundColor }} aria-hidden="true" />
        <span className="shrink-0 text-[11px] tabular-nums text-fg-subtle">{arg.timeText}</span>
        <span className="ca-event__title truncate text-xs font-medium">{props.patientName}</span>
      </div>
    );
  }
  // No faded text: on most of the colours, white below full opacity is under 4.5:1.
  return (
    <div className="flex min-w-0 flex-col overflow-hidden leading-tight">
      <span className="truncate text-[11px] font-medium tabular-nums">{arg.timeText}</span>
      <span className="ca-event__title truncate text-xs font-semibold">{props.patientName}</span>
      <span className="truncate text-[11px]">{props.professionalName}</span>
    </div>
  );
}

export function AppointmentsPage() {
  const { user } = useAuth();
  const clinicId = user?.clinicId || '';
  const queryClient = useQueryClient();
  const calendarRef = useRef<FullCalendar>(null);

  // A link (the notice of a new absence) may open a day, filtered, with one session standing out.
  const [searchParams] = useSearchParams();
  const [focus] = useState(() => readAgendaFocus(searchParams));
  const [view, setView] = useState<AgendaView>(() => (focus.date ? 'timeGridDay' : initialView()));
  const [title, setTitle] = useState('');
  const [range, setRange] = useState<VisibleRange | null>(null);
  const [professionalFilter, setProfessionalFilter] = useState(focus.professionalId ?? '');
  const [showFree, setShowFree] = useState(true);
  const [showCancelled, setShowCancelled] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [draft, setDraft] = useState<AppointmentDraft | null>(null);
  const [details, setDetails] = useState<Appointment | null>(null);

  const rangeKey = range ? [range.start.toISOString(), range.end.toISOString()] : [];

  const { data: appointments = [], isError } = useQuery({
    queryKey: ['appointments', clinicId, 'agenda', ...rangeKey, professionalFilter],
    queryFn: () =>
      appointmentsService.list(clinicId, {
        startDate: range!.start.toISOString(),
        endDate: range!.end.toISOString(),
        professionalId: professionalFilter || undefined,
      }),
    enabled: !!clinicId && !!range,
    // Keep the grid while paging dates, but never show (and let someone
    // drag) another professional's bookings while a new filter loads.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey.at(-1) === professionalFilter ? previous : undefined,
  });

  const { data: holidays = [] } = useQuery({
    queryKey: ['holidays', clinicId, ...rangeKey],
    queryFn: () =>
      scheduleService.holidays(clinicId, localDate(range!.start), localDate(new Date(range!.end.getTime() - 1))),
    enabled: !!clinicId && !!range,
    staleTime: 60 * 60 * 1000,
  });

  const freeWindow = range ? freeSlotWindow(range, new Date()) : null;
  const wantsFreeSlots = !!professionalFilter && showFree && view.startsWith('timeGrid') && !!freeWindow;
  const { data: availability } = useQuery({
    queryKey: ['availability', clinicId, professionalFilter, 'agenda', freeWindow?.from, freeWindow?.days],
    queryFn: () =>
      appointmentsService.availability(clinicId, {
        professionalId: professionalFilter,
        from: freeWindow!.from,
        days: freeWindow!.days,
        durationMinutes: 30,
        stepMinutes: 30,
        // A whole week of half-hour slots: fewer would leave its last days looking full.
        limit: 336,
      }),
    enabled: !!clinicId && wantsFreeSlots,
  });

  const { data: professionals } = useQuery({
    queryKey: ['professionals', clinicId],
    queryFn: () => professionalsService.list(clinicId),
    enabled: !!clinicId,
  });

  // Like the API: a professional sees the whole agenda and changes only their own.
  const ownAgendaOnly = user?.role === UserRole.PROFESSIONAL;
  const ownProfessionalId = ownAgendaOnly ? (professionals?.find((p) => p.userId === user.id)?.id ?? '') : undefined;
  const mayChange = useCallback(
    (professionalId: string) => ownProfessionalId === undefined || ownProfessionalId === professionalId,
    [ownProfessionalId],
  );

  const lookups = useMemo(
    () => ({
      professionals: new Map((professionals ?? []).map((p) => [p.id, p])),
      colors: professionalColorMap(professionals),
    }),
    [professionals],
  );

  const closed = useMemo(() => closedDays(holidays), [holidays]);

  const events = useMemo(
    () => [
      ...appointments
        .filter((a) => showCancelled || !HIDDEN_BY_DEFAULT.has(a.status))
        .map((a) => {
          const event = toAppointmentEvent(a, lookups);
          const shown = a.id === focus.appointmentId ? { ...event, classNames: [...(event.classNames as string[]), 'ca-event--focus'] } : event;
          return mayChange(a.professionalId) ? shown : { ...shown, editable: false };
        }),
      ...toHolidayEvents(holidays),
      ...(wantsFreeSlots && availability ? toFreeSlotEvents(availability.slots) : []),
    ],
    [appointments, holidays, availability, wantsFreeSlots, showCancelled, lookups, mayChange, focus.appointmentId],
  );

  const selectedProfessional = professionalFilter ? lookups.professionals.get(professionalFilter) : undefined;
  const hours = useMemo(() => visibleHours(professionals), [professionals]);
  const activeProfessionals = (professionals ?? []).filter((p) => p.isActive);

  // A professional of the link no longer in the list: the whole agenda, as the select shows.
  useEffect(() => {
    if (professionals && professionalFilter && !professionals.some((p) => p.isActive && p.id === professionalFilter)) {
      setProfessionalFilter('');
    }
  }, [professionals, professionalFilter]);

  const refresh = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['appointments', clinicId] });
    queryClient.invalidateQueries({ queryKey: ['availability', clinicId] });
  }, [queryClient, clinicId]);

  const api = () => calendarRef.current?.getApi();

  const openNew = (next: AppointmentDraft | null) => {
    setEditing(null);
    setDraft(next);
    setFormOpen(true);
  };

  const onSelect = (info: DateSelectArg) => {
    api()?.unselect();
    if (info.allDay) {
      // A click on a month cell zooms into that day; the all-day row of the
      // time grid is only for holiday labels.
      if (info.view.type === 'dayGridMonth') {
        api()?.changeView('timeGridDay', info.start);
      }
      return;
    }
    // A single click selects one 30-minute slot: keep the default duration.
    const dragged = info.end.getTime() - info.start.getTime() > SLOT_MINUTES * 60_000;
    openNew({ start: info.start, end: dragged ? info.end : undefined, professionalId: professionalFilter || undefined });
  };

  const onEventClick = (info: EventClickArg) => {
    const props = info.event.extendedProps as Partial<AppointmentEventProps>;
    if (props.kind === 'appointment' && props.appointment) {
      setDetails(props.appointment);
    }
  };

  const onEventChange = ({ event, revert }: EventChangeArg) => {
    void reschedule(
      { id: event.id, start: event.start, end: event.end, revert },
      {
        update: (id, start, end) => appointmentsService.update(clinicId, id, { startTime: start, endTime: end }),
        onSuccess: () => toast.success('Agendamento remarcado'),
        onError: (message) => toast.error('Não foi possível remarcar', message),
        onSettled: refresh,
      },
    );
  };

  const onDatesSet = (arg: DatesSetArg) => {
    setTitle(arg.view.title);
    setView(arg.view.type as AgendaView);
    setRange((current) =>
      current && current.start.getTime() === arg.start.getTime() && current.end.getTime() === arg.end.getTime()
        ? current
        : { start: arg.start, end: arg.end },
    );
  };

  /** A failure is shown by the dialog itself, where a screen reader hears it. */
  const changeStatus = async (appointment: Appointment, status: AppointmentStatus) => {
    const saved = await appointmentsService.changeStatus(clinicId, appointment.id, { status });
    toast.success('Status atualizado');
    // Done and no-show keep the dialog open, where "Desfazer" shows up for a while.
    setDetails(saved.outcomeAt ? (shown) => (shown?.id === appointment.id ? { ...shown, status: saved.status, outcomeAt: saved.outcomeAt } : shown) : null);
    refresh();
  };

  const undoOutcome = async (appointment: Appointment) => {
    const saved = await appointmentsService.undoOutcome(clinicId, appointment.id);
    toast.success('Resultado desfeito', 'A sessão voltou para confirmada.');
    setDetails((shown) => (shown?.id === appointment.id ? { ...shown, status: saved.status, outcomeAt: null } : shown));
    refresh();
  };

  const detailProps = details
    ? (toAppointmentEvent(details, lookups).extendedProps as AppointmentEventProps)
    : null;

  return (
    <div>
      <PageHeader
        title="Agenda"
        description="Arraste para remarcar, puxe a borda para mudar a duração e clique num horário vazio para agendar."
        icon={Calendar}
        actions={
          <Button onClick={() => openNew(professionalFilter ? { start: nextHalfHour(), professionalId: professionalFilter } : null)}>
            <Plus aria-hidden="true" />
            Novo agendamento
          </Button>
        }
      />

      <Card className="overflow-hidden p-0">
        <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon-sm" aria-label="Período anterior" onClick={() => api()?.prev()}>
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button variant="outline" size="icon-sm" aria-label="Próximo período" onClick={() => api()?.next()}>
              <ChevronRight aria-hidden="true" />
            </Button>
            <Button variant="outline" size="sm" onClick={() => api()?.today()}>
              Hoje
            </Button>
            <h2 className="ml-1 text-lg font-semibold tracking-tight text-fg first-letter:uppercase" aria-live="polite">
              {title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Visualização" className="inline-flex rounded-control bg-surface-muted p-1">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={view === v.id}
                  onClick={() => api()?.changeView(v.id)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus',
                    view === v.id ? 'bg-surface text-fg shadow-sm' : 'text-fg-muted hover:text-fg',
                  )}
                >
                  {v.label}
                </button>
              ))}
            </div>
            <div className="w-56">
              <Select
                aria-label="Profissional"
                value={professionalFilter}
                onChange={(e) => setProfessionalFilter(e.target.value)}
              >
                <option value="">Todos os profissionais</option>
                {activeProfessionals.map((p) => (
                  <option key={p.id} value={p.id}>
                    {personName(p)}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line px-4 py-2.5 text-xs text-fg-muted">
          {professionalFilter ? (
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-primary-700"
                checked={showFree}
                onChange={(e) => setShowFree(e.target.checked)}
              />
              <span className="inline-flex items-center gap-1.5">
                <span className="ca-legend-free size-3 rounded" aria-hidden="true" />
                Horários livres{view === 'dayGridMonth' || view === 'listWeek' ? ' (nas visões Dia e Semana)' : ''}
              </span>
            </label>
          ) : (
            <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5" aria-label="Cores por profissional">
              {activeProfessionals.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-md hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    onClick={() => setProfessionalFilter(p.id)}
                  >
                    <span className="size-2.5 rounded-full" style={{ backgroundColor: lookups.colors.get(p.id) }} aria-hidden="true" />
                    {personName(p)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="ca-legend-closed size-3 rounded" aria-hidden="true" />
            Feriado ou clínica fechada
          </span>
          <label className="ml-auto inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className="size-4 accent-primary-700"
              checked={showCancelled}
              onChange={(e) => setShowCancelled(e.target.checked)}
            />
            Mostrar cancelados
          </label>
        </div>

        {isError && (
          <p role="alert" className="border-b border-line bg-danger-50 px-4 py-2 text-sm text-danger-800 dark:bg-danger-950 dark:text-danger-200">
            Não foi possível carregar a agenda. Tente novamente.
          </p>
        )}

        <div className="ca-calendar p-2 sm:p-4">
          <FullCalendar
            ref={calendarRef}
            plugins={[timeGridPlugin, dayGridPlugin, listPlugin, interactionPlugin, luxonPlugin]}
            timeZone={clinicTimeZone()}
            locale={ptBrLocale}
            initialView={view}
            initialDate={focus.date}
            headerToolbar={false}
            height="auto"
            events={events}
            nowIndicator
            allDaySlot
            allDayText="Dia todo"
            slotMinTime={hours.slotMinTime}
            slotMaxTime={hours.slotMaxTime}
            slotDuration="00:30:00"
            snapDuration="00:15:00"
            slotEventOverlap={false}
            eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            displayEventEnd={false}
            eventMaxStack={3}
            dayMaxEvents={4}
            businessHours={businessHoursOf(selectedProfessional) ?? false}
            selectable
            selectMirror
            editable
            eventDurationEditable
            eventInteractive
            selectAllow={(span) => span.allDay || !touchesClosedDay(span.start, span.end, closed)}
            eventAllow={(span) => !touchesClosedDay(span.start, span.end, closed)}
            select={onSelect}
            eventClick={onEventClick}
            eventChange={onEventChange}
            eventContent={renderEvent}
            // The "+2" link of crowded hours is an <a> without href: it opens a popover, so it is a button.
            moreLinkDidMount={({ el }) => el.setAttribute('role', 'button')}
            eventDidMount={({ event, el }) => {
              if (event.id === focus.appointmentId) {
                el.setAttribute('aria-current', 'true');
                el.scrollIntoView?.({ block: 'center' });
              }
            }}
            datesSet={onDatesSet}
            dayCellClassNames={(arg: DayCellContentArg) => (closed.has(localDate(arg.date)) ? ['ca-day-closed'] : [])}
            noEventsText="Nenhum agendamento neste período"
          />
        </div>
      </Card>

      <AppointmentDetailsModal
        // One per appointment: a slow download must not lock, or show its error on, the next one.
        key={details?.id}
        appointment={details}
        patientName={detailProps?.patientName ?? ''}
        professionalName={detailProps?.professionalName ?? ''}
        onClose={() => setDetails(null)}
        onEdit={(appointment) => {
          setDetails(null);
          setDraft(null);
          setEditing(appointment);
          setFormOpen(true);
        }}
        onChangeStatus={changeStatus}
        onUndoOutcome={undoOutcome}
        readOnly={!!details && !mayChange(details.professionalId)}
        recordLink={
          details?.patientId && user && CLINICAL_ROLES.includes(user.role)
            ? `/patients/${details.patientId}/record?appointment=${details.id}`
            : undefined
        }
        onDownloadReceipt={
          user && RECEIPT_ROLES.includes(user.role)
            ? async (appointment) => {
                const { blob, filename } = await appointmentsService.receipt(clinicId, appointment.id);
                downloadFile(blob, filename);
              }
            : undefined
        }
        onSetValue={async (appointment, value) => {
          await appointmentsService.update(clinicId, appointment.id, { value });
          toast.success('Valor da sessão salvo');
          // The window may have been closed, or show another one, while it was saving.
          setDetails((shown) => (shown?.id === appointment.id ? { ...shown, value } : shown));
          refresh();
        }}
        onCancelFollowing={async (appointment) => {
          const { cancelled } = await seriesService.cancelFollowing(clinicId, appointment.seriesId!, appointment.id);
          toast.success(`${cancelled} sessões canceladas`);
          setDetails(null);
          refresh();
        }}
        onRescheduleFollowing={async (appointment, startTime) => {
          const { moved } = await seriesService.rescheduleFollowing(clinicId, appointment.seriesId!, appointment.id, startTime);
          toast.success(`${moved} sessões remarcadas para ${startTime}`);
          setDetails(null);
          refresh();
        }}
      />

      <AppointmentFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
          setDraft(null);
        }}
        clinicId={clinicId}
        appointment={editing}
        draft={draft}
        onlyProfessionalId={ownProfessionalId}
        onSuccess={refresh}
      />
    </div>
  );
}

/** The next :00 or :30 (Brazilian zones are whole hours from UTC, so this is the same on any of their clocks). */
function nextHalfHour(): Date {
  const step = 30 * 60_000;
  return new Date(Math.floor(Date.now() / step) * step + step);
}
