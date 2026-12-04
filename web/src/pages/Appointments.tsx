import { useState, useMemo } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { Calendar, Plus, UserRound } from 'lucide-react';
import { Card, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Label } from '../components/ui/Label';
import { Badge, type BadgeProps } from '../components/ui/Badge';
import { AppointmentFormModal } from '../components/appointments/AppointmentFormModal';
import { useAuth } from '../hooks/useAuth';
import { appointmentsService } from '../services/appointments.service';
import { patientsService } from '../services/patients.service';
import { professionalsService } from '../services/professionals.service';
import { toast } from '../store/toastStore';
import { AppointmentStatus } from '../types';
import type { Appointment } from '../types';
import { PageHeader } from '../components/layout/PageHeader';
import { Select } from '../components/ui/Select';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';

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

  const statusTones: Record<AppointmentStatus, BadgeProps['tone']> = {
    [AppointmentStatus.PENDING]: 'warning',
    [AppointmentStatus.CONFIRMED]: 'primary',
    [AppointmentStatus.COMPLETED]: 'success',
    [AppointmentStatus.CANCELLED]: 'danger',
    [AppointmentStatus.NO_SHOW]: 'neutral',
    [AppointmentStatus.NO_SHOW_WITHOUT_WARNING]: 'neutral',
    [AppointmentStatus.RESCHEDULED]: 'accent',
  };

  return (
    <div>
      <PageHeader
        title="Agenda"
        icon={Calendar}
        actions={
          <Button onClick={() => { setEditingAppointment(null); setFormOpen(true); }}>
          <Plus aria-hidden="true" />
          Novo Agendamento
        </Button>
        }
      />

      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="filter-date" className="mb-2 block">
                Data
              </Label>
              <Input
                id="filter-date"
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="filter-status" className="mb-2 block">
                Status
              </Label>
              <Select
                id="filter-status"
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value as AppointmentStatus | '')}
              >
                <option value="">Todos</option>
                {Object.values(AppointmentStatus).map((status) => (
                  <option key={status} value={status}>
                    {statusLabels[status]}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        {isLoading ? (
          <CardGridSkeleton count={3} />
        ) : isError ? (
          <Card>
            <CardContent className="pt-6">
              <p className="text-center text-danger-600 dark:text-danger-400">Erro ao carregar agendamentos. Tente novamente.</p>
            </CardContent>
          </Card>
        ) : appointments?.length === 0 ? (
          <EmptyState icon={Calendar} title="Nenhum agendamento encontrado" description="Ajuste os filtros ou cadastre um novo registro." />
        ) : (
          appointments?.map((appointment: Appointment) => (
            <Card key={appointment.id} className="transition-shadow hover:shadow-lg">
              <CardContent className="pt-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="font-semibold text-fg">
                        {new Date(appointment.startTime).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </h3>
                      <Badge tone={statusTones[appointment.status]} dot>
                        {statusLabels[appointment.status]}
                      </Badge>
                      {!appointment.patientId && (
                        <Badge tone="warning">Sem paciente definido</Badge>
                      )}
                    </div>
                    <p className="text-sm text-fg flex items-center gap-1.5">
                      <UserRound className="h-4 w-4 text-fg-subtle" />
                      {appointment.patientId ? (patientNameById.get(appointment.patientId) || 'Paciente') : 'Contato pendente'}
                      <span className="text-fg-subtle">·</span>
                      {professionalNameById.get(appointment.professionalId) || 'Profissional'}
                    </p>
                    <p className="text-sm text-fg-muted mt-1">
                      Duração: {Math.round((new Date(appointment.endTime).getTime() - new Date(appointment.startTime).getTime()) / 60000)} minutos
                    </p>
                    {appointment.notes && (
                      <p className="text-sm text-fg-muted mt-1">
                        {appointment.notes}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end gap-2 sm:max-w-[16rem]">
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
                        variant={action.variant === 'destructive' ? 'danger-soft' : 'outline'}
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
