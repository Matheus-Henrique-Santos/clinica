import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Calendar, Users, FileText, BarChart3, Briefcase, UserRound, Clock } from 'lucide-react';
import { Card, CardContent } from '../components/ui/Card';
import { buttonVariants } from '../components/ui/buttonVariants';
import { Badge } from '../components/ui/Badge';
import { PageHeader } from '../components/layout/PageHeader';
import { useAuth } from '../hooks/useAuth';
import { appointmentsService } from '../services/appointments.service';
import { patientsService } from '../services/patients.service';
import { professionalsService } from '../services/professionals.service';
import { UserRole, AppointmentStatus } from '../types';

const statusLabels: Record<string, string> = {
  [AppointmentStatus.PENDING]: 'Pendente',
  [AppointmentStatus.CONFIRMED]: 'Confirmado',
  [AppointmentStatus.COMPLETED]: 'Concluído',
  [AppointmentStatus.CANCELLED]: 'Cancelado',
  [AppointmentStatus.NO_SHOW]: 'Faltou',
  [AppointmentStatus.NO_SHOW_WITHOUT_WARNING]: 'Faltou sem aviso',
  [AppointmentStatus.RESCHEDULED]: 'Reagendado',
};

export function DashboardPage() {
  const { user } = useAuth();
  const clinicId = user?.clinicId || '';

  const statsRoles: UserRole[] = [UserRole.ADMIN, UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL, UserRole.RECEPTIONIST];
  const canSeeStats = user?.role && statsRoles.includes(user.role);

  // Local day, not the UTC one: after 21:00 in Brazil UTC is already tomorrow.
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const today = dayStart.toISOString();

  const { data: todayAppointments } = useQuery({
    queryKey: ['appointments', clinicId, today, 'dashboard'],
    queryFn: () => appointmentsService.list(clinicId, {
      startDate: dayStart.toISOString(),
      endDate: dayEnd.toISOString(),
    }),
    enabled: !!clinicId && !!canSeeStats,
  });

  const { data: patients } = useQuery({
    queryKey: ['patients', clinicId],
    queryFn: () => patientsService.list(clinicId),
    enabled: !!clinicId && !!canSeeStats,
  });

  const { data: professionals } = useQuery({
    queryKey: ['professionals', clinicId],
    queryFn: () => professionalsService.list(clinicId),
    enabled: !!clinicId && !!canSeeStats,
  });

  const patientNameById = new Map(patients?.map((p) => [p.id, `${p.firstName} ${p.lastName || ''}`.trim()]));
  const professionalNameById = new Map(professionals?.map((p) => [p.id, `${p.firstName} ${p.lastName}`.trim()]));

  const pendingToday = todayAppointments?.filter((a) => a.status === AppointmentStatus.PENDING).length || 0;
  const nextAppointments = todayAppointments
    ?.filter((a) => a.status === AppointmentStatus.PENDING || a.status === AppointmentStatus.CONFIRMED)
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
    .slice(0, 5);

  const stats = [
    { label: 'Agendamentos hoje', value: todayAppointments?.length ?? '—', icon: Calendar, accent: 'bg-primary-50 text-primary-700 dark:bg-primary-950 dark:text-primary-300' },
    { label: 'Pendentes de confirmação', value: pendingToday, icon: Clock, accent: 'bg-warning-50 text-warning-700 dark:bg-warning-950 dark:text-warning-300' },
    { label: 'Pacientes cadastrados', value: patients?.length ?? '—', icon: UserRound, accent: 'bg-success-50 text-success-700 dark:bg-success-950 dark:text-success-300' },
    { label: 'Profissionais ativos', value: professionals?.length ?? '—', icon: Briefcase, accent: 'bg-accent-50 text-accent-700 dark:bg-accent-950 dark:text-accent-300' },
  ];

  const navigationCards: { title: string; description: string; icon: typeof Calendar; href: string; roles: UserRole[] }[] = [
    {
      title: 'Agenda',
      description: 'Visualizar e gerenciar agendamentos',
      icon: Calendar,
      href: '/appointments',
      roles: [UserRole.ADMIN, UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL, UserRole.RECEPTIONIST],
    },
    {
      title: 'Pacientes',
      description: 'Gerenciar registro de pacientes',
      icon: Users,
      href: '/patients',
      roles: [UserRole.ADMIN, UserRole.CLINIC_OWNER, UserRole.RECEPTIONIST],
    },
    {
      title: 'Profissionais',
      description: 'Gerenciar profissionais da clínica',
      icon: Users,
      href: '/professionals',
      roles: [UserRole.ADMIN, UserRole.CLINIC_OWNER],
    },
    {
      title: 'Prontuários',
      description: 'Acessar e criar registros clínicos',
      icon: FileText,
      href: '/evolutions',
      roles: [UserRole.ADMIN, UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL],
    },
    {
      title: 'Relatórios',
      description: 'Gerar e baixar relatórios',
      icon: BarChart3,
      href: '/reports',
      roles: [UserRole.ADMIN, UserRole.CLINIC_OWNER],
    },
  ];

  const visibleCards = navigationCards.filter(card => card.roles.includes(user?.role as UserRole));

  return (
    <div>
      <PageHeader
        title={`Olá, ${user?.firstName ?? ''}!`}
        description="Resumo do dia e atalhos da clínica."
      />

      {canSeeStats && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            {stats.map((stat) => {
              const Icon = stat.icon;
              return (
                <Card key={stat.label}>
                  <CardContent className="pt-6">
                    <span className={`mb-4 flex size-10 items-center justify-center rounded-xl ${stat.accent}`}>
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <p className="text-3xl font-bold tracking-tight text-fg">{stat.value}</p>
                    <p className="text-sm text-fg-muted">{stat.label}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <Card className="mb-8">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-fg">Próximos agendamentos de hoje</h2>
                <Link to="/appointments" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                  Ver agenda completa
                </Link>
              </div>
              {!nextAppointments || nextAppointments.length === 0 ? (
                <p className="text-sm text-fg-muted">Nenhum agendamento pendente ou confirmado para hoje.</p>
              ) : (
                <div className="space-y-2">
                  {nextAppointments.map((a) => (
                    <div key={a.id} className="flex items-center justify-between py-2 border-b border-line last:border-0">
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-medium text-fg w-14">
                          {new Date(a.startTime).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <span className="text-sm text-fg-muted">
                          {a.patientId ? (patientNameById.get(a.patientId) || 'Paciente') : 'Contato pendente'}
                          {' · '}
                          {professionalNameById.get(a.professionalId) || 'Profissional'}
                        </span>
                      </div>
                      <Badge>{statusLabels[a.status]}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {visibleCards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.href} className="transition-shadow hover:shadow-lg">
              <CardContent className="pt-6">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <h3 className="text-lg font-semibold text-fg">
                      {card.title}
                    </h3>
                    <p className="text-sm text-fg-muted mt-1">
                      {card.description}
                    </p>
                  </div>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-700 dark:bg-primary-950 dark:text-primary-300">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                </div>
                <Link to={card.href} className={buttonVariants({ variant: 'outline', className: 'w-full' })}>
                  Acessar
                </Link>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
