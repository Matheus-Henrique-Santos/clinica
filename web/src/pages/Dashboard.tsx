import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Calendar, Users, FileText, BarChart3, Briefcase, UserRound, Clock } from 'lucide-react';
import { Card, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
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

  const today = new Date().toISOString().split('T')[0];

  const { data: todayAppointments } = useQuery({
    queryKey: ['appointments', clinicId, today, 'dashboard'],
    queryFn: () => appointmentsService.list(clinicId, {
      startDate: `${today}T00:00:00.000Z`,
      endDate: `${today}T23:59:59.999Z`,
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
    { label: 'Agendamentos hoje', value: todayAppointments?.length ?? '—', icon: Calendar, accent: 'text-blue-600 dark:text-blue-400' },
    { label: 'Pendentes de confirmação', value: pendingToday, icon: Clock, accent: 'text-amber-600 dark:text-amber-400' },
    { label: 'Pacientes cadastrados', value: patients?.length ?? '—', icon: UserRound, accent: 'text-green-600 dark:text-green-400' },
    { label: 'Profissionais ativos', value: professionals?.length ?? '—', icon: Briefcase, accent: 'text-purple-600 dark:text-purple-400' },
  ];

  const navigationCards = [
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
      roles: [UserRole.ADMIN, UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL, UserRole.RECEPTIONIST, UserRole.PATIENT],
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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
          Bem-vindo, {user?.firstName}!
        </h1>
        <p className="text-slate-600 dark:text-slate-400 mt-2">
          Gerencie sua clínica e agendamentos de forma fácil
        </p>
      </div>

      {canSeeStats && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            {stats.map((stat) => {
              const Icon = stat.icon;
              return (
                <Card key={stat.label}>
                  <CardContent className="pt-6">
                    <div className="flex items-center justify-between mb-2">
                      <Icon className={`h-5 w-5 ${stat.accent}`} />
                    </div>
                    <p className="text-2xl font-bold text-slate-900 dark:text-white">{stat.value}</p>
                    <p className="text-sm text-slate-600 dark:text-slate-400">{stat.label}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <Card className="mb-8">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Próximos agendamentos de hoje</h2>
                <Link to="/appointments">
                  <Button variant="outline" size="sm">Ver agenda completa</Button>
                </Link>
              </div>
              {!nextAppointments || nextAppointments.length === 0 ? (
                <p className="text-sm text-slate-600 dark:text-slate-400">Nenhum agendamento pendente ou confirmado para hoje.</p>
              ) : (
                <div className="space-y-2">
                  {nextAppointments.map((a) => (
                    <div key={a.id} className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800 last:border-0">
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-medium text-slate-900 dark:text-white w-14">
                          {new Date(a.startTime).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <span className="text-sm text-slate-600 dark:text-slate-400">
                          {a.patientId ? (patientNameById.get(a.patientId) || 'Paciente') : 'Contato pendente'}
                          {' · '}
                          {professionalNameById.get(a.professionalId) || 'Profissional'}
                        </span>
                      </div>
                      <span className="text-xs px-2 py-1 rounded-full font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {statusLabels[a.status]}
                      </span>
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
            <Card key={card.href} className="hover:shadow-md transition-shadow">
              <CardContent className="pt-6">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                      {card.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                      {card.description}
                    </p>
                  </div>
                  <Icon className="h-6 w-6 text-blue-600 dark:text-blue-400" />
                </div>
                <Link to={card.href}>
                  <Button variant="outline" className="w-full">
                    Acessar
                  </Button>
                </Link>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
