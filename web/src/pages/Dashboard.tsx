import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  ClipboardPen,
  FileText,
  Hourglass,
  UserX,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { buttonVariants } from '../components/ui/buttonVariants';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { Skeleton } from '../components/ui/Skeleton';
import { PageHeader } from '../components/layout/PageHeader';
import { WeekStrip } from '../components/dashboard/WeekStrip';
import {
  dateIn,
  formatLongDate,
  formatRate,
  formatShortDate,
  formatTime,
  greeting,
  nextIndex,
  shiftDate,
} from '../components/dashboard/dashboardModel';
import { statusLabels, statusTones } from '../components/agenda/agendaModel';
import { useAuth } from '../hooks/useAuth';
import { dashboardService, type DayDashboard } from '../services/dashboard.service';
import { UserRole } from '../types';
import { cn } from '../utils/cn';

const STAFF: ReadonlySet<string> = new Set([UserRole.ADMIN, UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL, UserRole.RECEPTIONIST]);

export function DashboardPage() {
  const { user } = useAuth();
  const clinicId = user?.clinicId ?? '';
  const isStaff = !!user?.role && STAFF.has(user.role);
  // Undefined = "today" as the clinic sees it; the API resolves it.
  const [date, setDate] = useState<string | undefined>();

  const { data, isLoading, isError, isPlaceholderData, refetch } = useQuery({
    queryKey: ['dashboard', clinicId, date ?? 'today'],
    queryFn: () => dashboardService.day(clinicId, date),
    enabled: !!clinicId && isStaff,
    refetchInterval: 60_000,
    placeholderData: (previous) => previous,
  });

  const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: data?.timeZone }).format(new Date()));
  const title = `${greeting(hour)}, ${user?.firstName ?? ''}!`;

  if (!isStaff) {
    return (
      <div>
        <PageHeader title={title} description="Acompanhe seus registros na clínica." />
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Prontuários</CardTitle>
            <CardDescription>Consulte os registros dos seus atendimentos.</CardDescription>
          </CardHeader>
          <CardContent>
            <Link to="/evolutions" className={buttonVariants({ variant: 'outline', className: 'w-full' })}>
              Acessar
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const today = data ? dateIn(data.timeZone) : undefined;
  const isToday = !!data && data.date === today;

  return (
    <div>
      <PageHeader
        title={title}
        description={
          data
            ? `${isToday ? 'Hoje, ' : ''}${formatLongDate(data.date)} · ${data.scope === 'professional' ? 'sua agenda' : 'toda a clínica'}`
            : 'Resumo do dia da clínica.'
        }
        actions={
          <>
            <div className="flex items-center rounded-xl border border-line bg-surface p-1" role="group" aria-label="Navegar entre dias">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Dia anterior"
                disabled={!data}
                onClick={() => data && setDate((current) => shiftDate(current ?? data.date, -1))}
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Button>
              <Button variant="ghost" size="sm" className="h-8" disabled={!data || isToday} onClick={() => setDate(undefined)}>
                Hoje
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Próximo dia"
                disabled={!data}
                onClick={() => data && setDate((current) => shiftDate(current ?? data.date, 1))}
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <Link to="/appointments" className={buttonVariants({ variant: 'primary' })}>
              <CalendarPlus className="size-4" aria-hidden="true" />
              Novo agendamento
            </Link>
          </>
        }
      />

      {isError && !data ? (
        <EmptyState
          icon={AlertTriangle}
          title="Não foi possível carregar o painel"
          description="Verifique sua conexão e tente novamente."
          action={<Button onClick={() => void refetch()}>Tentar de novo</Button>}
        />
      ) : isLoading || !data ? (
        <DashboardSkeleton />
      ) : (
        <div aria-busy={isPlaceholderData} className={cn('transition-opacity', isPlaceholderData && 'pointer-events-none opacity-60')}>
          <DashboardBody data={data} isToday={isToday} onSelectDate={(d) => setDate(d === today ? undefined : d)} />
        </div>
      )}
    </div>
  );
}

function DashboardBody({
  data,
  isToday,
  onSelectDate,
}: {
  data: DayDashboard;
  isToday: boolean;
  onSelectDate: (date: string) => void;
}) {
  const { totals, attendance } = data;
  const finished = attendance.attended + attendance.missed;

  return (
    <div className="space-y-6">
      {data.holiday && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-card border border-warning-200 bg-warning-50 px-4 py-3 text-warning-900 dark:border-warning-800 dark:bg-warning-950 dark:text-warning-100"
        >
          <CalendarDays className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <p className="text-sm">
            <span className="font-semibold">{data.holiday.name}</span>
            {data.holiday.closed ? ' — clínica fechada, sem novos horários.' : ' — ponto facultativo, a clínica abre.'}
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4 [&>*]:min-w-0">
        <Stat icon={CalendarCheck} tone="primary" label="Atendimentos no dia" value={totals.scheduled} hint={`${totals.completed} realizados`} />
        <Stat
          icon={CalendarClock}
          tone="success"
          label="Confirmados"
          value={totals.confirmed}
          hint={totals.scheduled ? `${Math.round((totals.confirmed / totals.scheduled) * 100)}% do dia` : 'nenhum marcado'}
        />
        <Stat icon={Hourglass} tone="warning" label="A confirmar" value={totals.pending} hint={totals.cancelled ? `${totals.cancelled} cancelados` : 'sem cancelamentos'} />
        <Stat
          icon={UserX}
          tone="accent"
          label={`Faltas · ${attendance.windowDays} dias`}
          value={formatRate(attendance.noShowRate)}
          hint={finished ? `${attendance.missed} de ${finished} sessões` : 'sem sessões finalizadas'}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between gap-4 space-y-0">
            <div>
              <CardTitle>Agenda do dia</CardTitle>
              <CardDescription>
                {data.agenda.length === 0
                  ? 'Nada marcado.'
                  : `${data.agenda.length} ${data.agenda.length === 1 ? 'atendimento' : 'atendimentos'}`}
              </CardDescription>
            </div>
            <Link to="/appointments" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              Abrir agenda
            </Link>
          </CardHeader>
          <CardContent>
            <AgendaList data={data} isToday={isToday} />
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Próximos 7 dias</CardTitle>
              <CardDescription>Toque num dia para ver o resumo.</CardDescription>
            </CardHeader>
            <CardContent>
              <WeekStrip days={data.week} selected={data.date} onSelect={onSelectDate} />
            </CardContent>
          </Card>

          {data.pendingRecords && <PendingRecords data={data} pending={data.pendingRecords} />}
        </div>
      </div>
    </div>
  );
}

const STAT_TONES = {
  primary: 'bg-primary-50 text-primary-700 dark:bg-primary-950 dark:text-primary-300',
  success: 'bg-success-50 text-success-700 dark:bg-success-950 dark:text-success-300',
  warning: 'bg-warning-50 text-warning-700 dark:bg-warning-950 dark:text-warning-300',
  accent: 'bg-accent-50 text-accent-700 dark:bg-accent-950 dark:text-accent-300',
} as const;

function Stat({
  icon: Icon,
  tone,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  tone: keyof typeof STAT_TONES;
  label: string;
  value: number | string;
  hint: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 pt-6">
        <div className="min-w-0">
          <p className="text-sm font-medium text-fg-muted sm:truncate">{label}</p>
          <p className="mt-1 text-3xl font-bold tracking-tight text-fg tabular-nums">{value}</p>
          <p className="mt-1 text-xs text-fg-subtle sm:truncate">{hint}</p>
        </div>
        <span className={cn('hidden size-10 shrink-0 items-center justify-center rounded-xl sm:flex', STAT_TONES[tone])}>
          <Icon className="size-5" aria-hidden="true" />
        </span>
      </CardContent>
    </Card>
  );
}

function AgendaList({ data, isToday }: { data: DayDashboard; isToday: boolean }) {
  if (data.agenda.length === 0) {
    return (
      <EmptyState
        icon={CalendarDays}
        title={data.holiday?.closed ? 'Clínica fechada neste dia' : 'Nenhum atendimento neste dia'}
        description="Use a agenda para encontrar horários livres e marcar."
        className="py-10"
      />
    );
  }

  const next = isToday ? nextIndex(data.agenda, new Date()) : -1;
  const showProfessional = data.scope === 'clinic';

  return (
    <ol className="relative space-y-1" aria-label="Atendimentos do dia">
      {data.agenda.map((item, index) => {
        const past = isToday && (next === -1 || index < next);
        return (
          <li key={item.id}>
            {index === next && (
              <div className="my-2 flex items-center gap-2" aria-hidden="true">
                <span className="size-2 rounded-full bg-accent-500" />
                <span className="h-px flex-1 bg-accent-300 dark:bg-accent-700" />
                <span className="text-[11px] font-semibold uppercase tracking-wide text-accent-700 dark:text-accent-300">agora</span>
              </div>
            )}
            <div
              className={cn(
                'flex items-center gap-4 rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-muted',
                index === next && 'bg-primary-50/60 ring-1 ring-primary-200 dark:bg-primary-950/60 dark:ring-primary-800',
              )}
            >
              <div className="w-24 shrink-0 tabular-nums">
                <p className={cn('text-sm', past ? 'font-medium text-fg-muted' : 'font-semibold text-fg')}>{formatTime(item.startTime, data.timeZone)}</p>
                <p className="text-xs text-fg-subtle">até {formatTime(item.endTime, data.timeZone)}</p>
              </div>
              <div className="min-w-0 flex-1">
                <p className={cn('truncate text-sm', past ? 'text-fg-muted' : 'font-medium text-fg')}>{item.patientName ?? 'Horário sem paciente'}</p>
                <p className="truncate text-xs text-fg-subtle">
                  {[showProfessional ? item.professionalName : null, item.seriesId ? 'Pacote de sessões' : null]
                    .filter(Boolean)
                    .join(' · ') || 'Atendimento avulso'}
                </p>
              </div>
              {index === next && <Badge tone="accent">Próximo</Badge>}
              <Badge tone={statusTones[item.status]} dot>
                {statusLabels[item.status]}
              </Badge>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function PendingRecords({
  data,
  pending,
}: {
  data: DayDashboard;
  pending: NonNullable<DayDashboard['pendingRecords']>;
}) {
  return (
    <Card role="region" aria-labelledby="pending-records-title">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle id="pending-records-title">Evoluções pendentes</CardTitle>
          {pending.total > 0 && <Badge tone="warning">{pending.total}</Badge>}
        </div>
        <CardDescription>Sessões realizadas nos últimos {pending.windowDays} dias sem evolução assinada.</CardDescription>
      </CardHeader>
      <CardContent>
        {pending.items.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl bg-success-50 px-4 py-3 text-sm text-success-800 dark:bg-success-950 dark:text-success-200">
            <ClipboardPen className="size-5 shrink-0" aria-hidden="true" />
            Tudo em dia. Nenhuma evolução esperando.
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {pending.items.map((item) => (
              <li key={item.appointmentId}>
                <Link
                  to={`/patients/${item.patientId}/record?appointment=${item.appointmentId}`}
                  className="flex items-center gap-3 rounded-lg px-1 py-2.5 transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <FileText className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-fg">{item.patientName ?? 'Paciente'}</span>
                    <span className="block truncate text-xs text-fg-subtle">
                      {formatShortDate(item.startTime, data.timeZone)} às {formatTime(item.startTime, data.timeZone)}
                      {data.scope === 'clinic' && item.professionalName ? ` · ${item.professionalName}` : ''}
                    </span>
                  </span>
                  <Badge tone={item.hasDraft ? 'primary' : 'neutral'}>{item.hasDraft ? 'Rascunho' : 'Sem registro'}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {pending.total > pending.items.length && (
          <p className="mt-3 text-xs text-fg-subtle">
            Mostrando {pending.items.length} de {pending.total}.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando painel">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-32 rounded-card" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-96 rounded-card lg:col-span-2" />
        <Skeleton className="h-96 rounded-card" />
      </div>
    </div>
  );
}
