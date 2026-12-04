import { useState } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { Users, Plus, Search, Trash2 } from 'lucide-react';
import { Card, CardContent } from '../components/ui/Card';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { buttonVariants } from '../components/ui/buttonVariants';
import { cn } from '../utils/cn';
import { Input } from '../components/ui/Input';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { PatientFormModal } from '../components/patients/PatientFormModal';
import { useAuth } from '../hooks/useAuth';
import { UserRole } from '../types';
import { patientsService } from '../services/patients.service';
import { toast } from '../store/toastStore';
import type { Patient } from '../types';
import { PageHeader } from '../components/layout/PageHeader';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';

export function PatientsPage() {
  const { user } = useAuth();
  // Reception manages patients but does not open their health record.
  const canOpenRecord = user?.role === UserRole.CLINIC_OWNER || user?.role === UserRole.PROFESSIONAL;
  const clinicId = user?.clinicId || '';
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [deletingPatient, setDeletingPatient] = useState<Patient | null>(null);

  const { data: patients, isLoading, isError } = useQuery({
    queryKey: ['patients', clinicId, searchQuery],
    queryFn: () => (searchQuery ? patientsService.search(clinicId, searchQuery) : patientsService.list(clinicId)),
    enabled: !!clinicId,
  });

  const deleteMutation = useMutation({
    mutationFn: (patientId: string) => patientsService.delete(clinicId, patientId),
    onSuccess: () => {
      toast.success('Paciente removido');
      queryClient.invalidateQueries({ queryKey: ['patients', clinicId] });
      setDeletingPatient(null);
    },
    onError: (err: any) => {
      toast.error('Erro ao remover paciente', err.response?.data?.message?.toString());
    },
  });

  const openCreate = () => {
    setEditingPatient(null);
    setFormOpen(true);
  };

  const openEdit = (patient: Patient) => {
    setEditingPatient(patient);
    setFormOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Pacientes"
        icon={Users}
        actions={
          <Button onClick={openCreate}>
          <Plus aria-hidden="true" />
          Novo Paciente
        </Button>
        }
      />

      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-5 w-5 text-fg-subtle" />
            <Input
              placeholder="Buscar por nome ou CPF..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {isLoading ? (
          <CardGridSkeleton count={3} className="md:col-span-2 lg:col-span-3" />
        ) : isError ? (
          <Card className="md:col-span-2 lg:col-span-3">
            <CardContent className="pt-6">
              <p className="text-center text-danger-600 dark:text-danger-400">Erro ao carregar pacientes. Tente novamente.</p>
            </CardContent>
          </Card>
        ) : patients?.length === 0 ? (
          <EmptyState icon={Users} title="Nenhum paciente encontrado" description="Ajuste os filtros ou cadastre um novo registro." className="md:col-span-2 lg:col-span-3" />
        ) : (
          patients?.map((patient) => (
            <Card key={patient.id} className="transition-shadow hover:shadow-lg">
              <CardContent className="pt-6">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <h3 className="font-semibold text-fg">
                    {patient.firstName} {patient.lastName}
                  </h3>
                  {(!patient.cpf || !patient.dateOfBirth) && (
                    <span className="shrink-0 text-xs px-2 py-0.5 rounded-full font-medium bg-warning-100 text-warning-800 dark:bg-warning-900 dark:text-warning-200">
                      Cadastro incompleto
                    </span>
                  )}
                </div>
                <div className="space-y-1 text-sm text-fg-muted mb-4">
                  {patient.email && <p>📧 {patient.email}</p>}
                  {patient.phone && <p>📱 {patient.phone}</p>}
                  {patient.cpf && <p>📋 CPF: {patient.cpf}</p>}
                  {patient.healthInsurance && (
                    <p>🏥 Convênio: {patient.healthInsurance}</p>
                  )}
                  {patient.diagnosis && (
                    <p className="line-clamp-2">🩺 {patient.diagnosis}</p>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" className="flex-1" onClick={() => openEdit(patient)}>
                    Ver Detalhes
                  </Button>
                  {canOpenRecord && (
                    <Link to={`/patients/${patient.id}/record`} className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'flex-1')}>
                      Prontuário
                    </Link>
                  )}
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => setDeletingPatient(patient)}
                    aria-label="Excluir paciente"
                  >
                    <Trash2 className="h-4 w-4 text-danger-600 dark:text-danger-400" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <PatientFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        clinicId={clinicId}
        patient={editingPatient}
        onSuccess={() => queryClient.invalidateQueries({ queryKey: ['patients', clinicId] })}
      />

      <ConfirmDialog
        open={!!deletingPatient}
        onClose={() => setDeletingPatient(null)}
        onConfirm={() => deletingPatient && deleteMutation.mutate(deletingPatient.id)}
        title="Excluir paciente"
        description={`Tem certeza que deseja excluir ${deletingPatient?.firstName} ${deletingPatient?.lastName}?`}
        confirmLabel="Excluir"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
