import { useState, useMemo } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { Calendar, Plus, UserRound } from 'lucide-react';
import { Card, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { AppointmentFormModal } from '../components/appointments/AppointmentFormModal';
import { useAuth } from '../hooks/useAuth';
import { appointmentsService } from '../services/appointments.service';
import { patientsService } from '../services/patients.service';
import { professionalsService } from '../services/professionals.service';
import { toast } from '../store/toastStore';
import { AppointmentStatus } from '../types';
import type { Appointment } from '../types';

const nextStatusActions: Partial<Record<AppointmentStatus, { label: string; status: AppointmentStatus; variant: 'default' | 'destructive' }[]>> = {
  [AppointmentStatus.PENDING]: [
    { label: 'Confirmar', status: AppointmentStatus.CONFIRMED, variant: 'default' },
    { label: 'Cancelar', status: AppointmentStatus.CANCELLED, variant: 'destructive' },
  ],
  [AppointmentStatus.CONFIRMED]: [
    { label: 'Concluir', status: AppointmentStatus.COMPLETED, variant: 'default' },
    { label: 'Faltou', status: AppointmentStatus.NO_SHOW, variant: 'destructive' },
    { label: 'Cancelar', status: AppointmentStatus.CANCELLED, variant: 'destructive' },
  ],
};

const statusLabels: Record<AppointmentStatus, string> = {
  [AppointmentStatus.PENDING]: 'Pendente',
  [AppointmentStatus.CONFIRMED]: 'Confirmado',
  [AppointmentStatus.COMPLETED]: 'Concluído',
  [AppointmentStatus.CANCELLED]: 'Cancelado',
  [AppointmentStatus.NO_SHOW]: 'Faltou',
  [AppointmentStatus.NO_SHOW_WITHOUT_WARNING]: 'Faltou sem aviso',
  [AppointmentStatus.RESCHEDULED]: 'Reagendado',
};

export function AppointmentsPage() {
  const { user } = useAuth();
  const clinicId = user?.clinicId || '';
  const queryClient = useQueryClient();

  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [selectedStatus, setSelectedStatus] = useState<AppointmentStatus | ''>('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState<Appointment | null>(null);

  const dayStart = `${selectedDate}T00:00:00.000Z`;
  const dayEnd = `${selectedDate}T23:59:59.999Z`;

  const { data: appointments, isLoading, isError } = useQuery({
    queryKey: ['appointments', clinicId, selectedDate, selectedStatus],
    queryFn: () => appointmentsService.list(clinicId, {
      startDate: dayStart,
      endDate: dayEnd,
      status: (selectedStatus as AppointmentStatus) || undefined,
    }),
    enabled: !!clinicId,
  });

  const { data: patients } = useQuery({
    queryKey: ['patients', clinicId],
    queryFn: () => patientsService.list(clinicId),
    enabled: !!clinicId,
  });

  const { data: professionals } = useQuery({
    queryKey: ['professionals', clinicId],
    queryFn: () => professionalsService.list(clinicId),
    enabled: !!clinicId,
  });

  const patientNameById = useMemo(() => {
    const map = new Map<string, string>();
    patients?.forEach((p) => map.set(p.id, `${p.firstName} ${p.lastName || ''}`.trim()));
    return map;
  }, [patients]);

  const professionalNameById = useMemo(() => {
    const map = new Map<string, string>();
    professionals?.forEach((p) => map.set(p.id, `${p.firstName} ${p.lastName}`.trim()));
    return map;
  }, [professionals]);

  const statusMutation = useMutation({
    mutationFn: ({ appointmentId, status }: { appointmentId: string; status: AppointmentStatus }) =>
      appointmentsService.changeStatus(clinicId, appointmentId, { status }),
    onSuccess: () => {
      toast.success('Status atualizado');
      queryClient.invalidateQueries({ queryKey: ['appointments', clinicId] });
    },
    onError: (err: any) => {
      toast.error('Erro ao atualizar status', err.response?.data?.message?.toString());
    },
  });

  const statusColors: Record<AppointmentStatus, string> = {
    [AppointmentStatus.PENDING]: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
    [AppointmentStatus.CONFIRMED]: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
    [AppointmentStatus.COMPLETED]: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
    [AppointmentStatus.CANCELLED]: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
    [AppointmentStatus.NO_SHOW]: 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200',
    [AppointmentStatus.NO_SHOW_WITHOUT_WARNING]: 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200',
    [AppointmentStatus.RESCHEDULED]: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-3">
          <Calendar className="h-8 w-8 text-blue-600 dark:text-blue-400" />
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            Agenda
          </h1>
        </div>
        <Button onClick={() => { setEditingAppointment(null); setFormOpen(true); }}>
          <Plus className="h-5 w-5 mr-2" />
          Novo Agendamento
        </Button>
      </div>

      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                Data
              </label>
              <Input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                Status
              </label>
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value as AppointmentStatus | '')}
                className="w-full px-3 py-2 border border-slate-200 rounded-md dark:bg-slate-950 dark:border-slate-800"
              >
                <option value="">Todos</option>
                {Object.values(AppointmentStatus).map((status) => (
                  <option key={status} value={status}>
                    {statusLabels[status]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        {isLoading ? (
          <Card>
            <CardContent className="pt-6">
              <p className="text-center text-slate-600 dark:text-slate-400">Carregando agendamentos...</p>
            </CardContent>
          </Card>
        ) : isError ? (
          <Card>
            <CardContent className="pt-6">
              <p className="text-center text-red-600 dark:text-red-400">Erro ao carregar agendamentos. Tente novamente.</p>
            </CardContent>
          </Card>
        ) : appointments?.length === 0 ? (
          <Card>
            <CardContent className="pt-6">
              <p className="text-center text-slate-600 dark:text-slate-400">Nenhum agendamento encontrado</p>
            </CardContent>
          </Card>
        ) : (
          appointments?.map((appointment: Appointment) => (
            <Card key={appointment.id} className="hover:shadow-md transition-shadow">
              <CardContent className="pt-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="font-semibold text-slate-900 dark:text-white">
                        {new Date(appointment.startTime).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </h3>
                      <span className={`text-xs px-2 py-1 rounded-full font-medium ${statusColors[appointment.status]}`}>
                        {statusLabels[appointment.status]}
                      </span>
                      {!appointment.patientId && (
                        <span className="text-xs px-2 py-1 rounded-full font-medium bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                          Sem paciente definido
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                      <UserRound className="h-4 w-4 text-slate-400" />
                      {appointment.patientId ? (patientNameById.get(appointment.patientId) || 'Paciente') : 'Contato pendente'}
                      <span className="text-slate-400">·</span>
                      {professionalNameById.get(appointment.professionalId) || 'Profissional'}
                    </p>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                      Duração: {Math.round((new Date(appointment.endTime).getTime() - new Date(appointment.startTime).getTime()) / 60000)} minutos
                    </p>
                    {appointment.notes && (
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                        💬 {appointment.notes}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col gap-2 shrink-0">
                    {(appointment.status === AppointmentStatus.PENDING || appointment.status === AppointmentStatus.CONFIRMED) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => { setEditingAppointment(appointment); setFormOpen(true); }}
                      >
                        Editar
                      </Button>
                    )}
                    {nextStatusActions[appointment.status]?.map((action) => (
                      <Button
                        key={action.status}
                        variant={action.variant === 'destructive' ? 'destructive' : 'outline'}
                        size="sm"
                        disabled={statusMutation.isPending}
                        onClick={() => statusMutation.mutate({ appointmentId: appointment.id, status: action.status })}
                      >
                        {action.label}
                      </Button>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <AppointmentFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingAppointment(null); }}
        clinicId={clinicId}
        appointment={editingAppointment}
        onSuccess={() => queryClient.invalidateQueries({ queryKey: ['appointments', clinicId] })}
      />
    </div>
  );
}
