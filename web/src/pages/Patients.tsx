import { useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { Users, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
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

const PAGE_SIZE = 50;

export function PatientsPage() {
  const { user } = useAuth();
  // Reception manages patients but does not open their health record.
  const canDelete = user?.role === UserRole.CLINIC_OWNER || user?.role === UserRole.RECEPTIONIST;
  const canOpenRecord = user?.role === UserRole.CLINIC_OWNER || user?.role === UserRole.PROFESSIONAL;
  const clinicId = user?.clinicId || '';
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [removed, setRemoved] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [deletingPatient, setDeletingPatient] = useState<Patient | null>(null);

  const search = searchQuery.trim();

  // Without a search the list is paged: 50 at a time, "Carregar mais" for the
  // next ones. A search asks the server and shows its best 20 matches.
  const browse = useInfiniteQuery({
    queryKey: ['patients', clinicId, 'pages', removed],
    queryFn: ({ pageParam }) => patientsService.page(clinicId, pageParam, PAGE_SIZE, removed),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
      return last.items.length > 0 && loaded < last.total ? loaded : undefined;
    },
    enabled: !!clinicId && !search,
  });
  const found = useQuery({
    queryKey: ['patients', clinicId, 'search', search, removed],
    queryFn: () => patientsService.search(clinicId, search, removed),
    enabled: !!clinicId && !!search,
  });

  const active = search ? found : browse;
  const patients = search ? found.data : browse.data?.pages.flatMap((page) => page.items);
  const total = browse.data?.pages.at(-1)?.total ?? 0;
  const { isLoading, isError } = active;

  const deleteMutation = useMutation({
    mutationFn: (patientId: string) => patientsService.delete(clinicId, patientId),
    onSuccess: () => {
      toast.success('Paciente excluído', 'Para trazer de volta, marque "Mostrar excluídos".');
      queryClient.invalidateQueries({ queryKey: ['patients', clinicId] });
    },
    onError: (err: any) => {
      toast.error('Paciente não excluído', err.response?.data?.message?.toString());
    },
    onSettled: () => setDeletingPatient(null),
  });

  const restoreMutation = useMutation({
    mutationFn: (patientId: string) => patientsService.restore(clinicId, patientId),
    onSuccess: (patient) => {
      toast.success(`${patient.firstName} voltou à lista de pacientes`);
      // The card, and the button in it, is about to leave this list.
      document.getElementById('conteudo')?.focus({ preventScroll: true });
      queryClient.invalidateQueries({ queryKey: ['patients', clinicId] });
    },
    onError: (err: any) => toast.error('Erro ao restaurar paciente', err.response?.data?.message?.toString()),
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
              aria-label="Buscar paciente por nome, CPF ou telefone"
              placeholder="Buscar por nome, CPF ou telefone"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
          <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm text-fg-muted">
            <input
              type="checkbox"
              className="size-4 accent-primary-700"
              checked={removed}
              onChange={(e) => setRemoved(e.target.checked)}
            />
            Mostrar excluídos
          </label>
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
          <EmptyState icon={Users} title={removed && !search ? 'Nenhum paciente excluído' : 'Nenhum paciente encontrado'} description={removed ? (search ? 'Confira a busca entre os excluídos.' : 'Quem for excluído aparece aqui, com o prontuário guardado.') : search ? 'Confira a busca ou cadastre um novo paciente.' : 'Cadastre o primeiro paciente da clínica.'} className="md:col-span-2 lg:col-span-3" />
        ) : (
          patients?.map((patient) => (
            <Card key={patient.id} className="transition-shadow hover:shadow-lg">
              <CardContent className="pt-6">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <h3 className="min-w-0 break-words font-semibold text-fg">
                    {patient.firstName} {patient.lastName}
                  </h3>
                  {!removed && (!patient.cpf || !patient.dateOfBirth) && (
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
                  {!removed && (
                    <Button variant="outline" size="sm" className="flex-1" onClick={() => openEdit(patient)}>
                      Ver Detalhes
                    </Button>
                  )}
                  {removed && canDelete && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => restoreMutation.mutate(patient.id)}
                      disabled={restoreMutation.isPending}
                      aria-label={`Restaurar ${patient.firstName} ${patient.lastName ?? ''}`.trim()}
                    >
                      <RotateCcw aria-hidden="true" />
                      Restaurar
                    </Button>
                  )}
                  {canOpenRecord && (
                    <Link to={`/patients/${patient.id}/record`} className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'flex-1')}>
                      Prontuário
                    </Link>
                  )}
                  {!removed && canDelete && (
                    <Button
                      variant="outline"
                      size="icon"
                      title="Excluir"
                      onClick={() => setDeletingPatient(patient)}
                      aria-label={`Excluir ${patient.firstName} ${patient.lastName ?? ''}`.trim()}
                    >
                      <Trash2 className="h-4 w-4 text-danger-600 dark:text-danger-400" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {!search && patients && patients.length > 0 && (
        <div className="mt-6 flex flex-col items-center gap-3 text-sm text-fg-muted">
          <p aria-live="polite">
            Mostrando {patients.length} de {total} pacientes
          </p>
          {browse.hasNextPage && (
            <Button variant="outline" onClick={() => browse.fetchNextPage()} loading={browse.isFetchingNextPage}>
              Carregar mais
            </Button>
          )}
        </div>
      )}
      {search && patients && patients.length >= 20 && (
        <p className="mt-6 text-center text-sm text-fg-muted">
          Mostrando os 20 primeiros resultados. Refine a busca para encontrar outros.
        </p>
      )}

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
        description={`${deletingPatient?.firstName} ${deletingPatient?.lastName ?? ''} sai das listas e da agenda. O prontuário e o histórico continuam guardados, e dá para restaurar depois.`}
        confirmLabel="Excluir"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
