import { useState } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { Users, Plus, Search, Trash2 } from 'lucide-react';
import { Card, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { PatientFormModal } from '../components/patients/PatientFormModal';
import { useAuth } from '../hooks/useAuth';
import { patientsService } from '../services/patients.service';
import { toast } from '../store/toastStore';
import type { Patient } from '../types';

export function PatientsPage() {
  const { user } = useAuth();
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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-3">
          <Users className="h-8 w-8 text-blue-600 dark:text-blue-400" />
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            Pacientes
          </h1>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-5 w-5 mr-2" />
          Novo Paciente
        </Button>
      </div>

      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-5 w-5 text-slate-400" />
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
          <Card>
            <CardContent className="pt-6">
              <p className="text-center text-slate-600 dark:text-slate-400">Carregando pacientes...</p>
            </CardContent>
          </Card>
        ) : isError ? (
          <Card className="md:col-span-2 lg:col-span-3">
            <CardContent className="pt-6">
              <p className="text-center text-red-600 dark:text-red-400">Erro ao carregar pacientes. Tente novamente.</p>
            </CardContent>
          </Card>
        ) : patients?.length === 0 ? (
          <Card className="md:col-span-2 lg:col-span-3">
            <CardContent className="pt-6">
              <p className="text-center text-slate-600 dark:text-slate-400">Nenhum paciente encontrado</p>
            </CardContent>
          </Card>
        ) : (
          patients?.map((patient) => (
            <Card key={patient.id} className="hover:shadow-md transition-shadow">
              <CardContent className="pt-6">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <h3 className="font-semibold text-slate-900 dark:text-white">
                    {patient.firstName} {patient.lastName}
                  </h3>
                  {(!patient.cpf || !patient.dateOfBirth) && (
                    <span className="shrink-0 text-xs px-2 py-0.5 rounded-full font-medium bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                      Cadastro incompleto
                    </span>
                  )}
                </div>
                <div className="space-y-1 text-sm text-slate-600 dark:text-slate-400 mb-4">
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
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => setDeletingPatient(patient)}
                    aria-label="Excluir paciente"
                  >
                    <Trash2 className="h-4 w-4 text-red-600 dark:text-red-400" />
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
