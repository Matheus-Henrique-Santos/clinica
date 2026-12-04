import { useState, useMemo } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { FileText, Plus, Search, Trash2 } from 'lucide-react';
import { Card, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { PageHeader } from '../components/layout/PageHeader';
import { Input } from '../components/ui/Input';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EvolutionFormModal } from '../components/evolutions/EvolutionFormModal';
import { useAuth } from '../hooks/useAuth';
import { evolutionsService } from '../services/evolutions.service';
import { toast } from '../store/toastStore';
import { UserRole } from '../types';
import type { Evolution } from '../types';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';

export function EvolutionsPage() {
  const { user } = useAuth();
  const clinicId = user?.clinicId || '';
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingEvolution, setEditingEvolution] = useState<Evolution | null>(null);
  const [deletingEvolution, setDeletingEvolution] = useState<Evolution | null>(null);

  const { data: evolutions, isLoading, isError } = useQuery({
    queryKey: ['evolutions', clinicId],
    queryFn: () => evolutionsService.list(clinicId),
    enabled: !!clinicId,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => evolutionsService.delete(clinicId, id),
    onSuccess: () => {
      toast.success('Prontuário removido');
      queryClient.invalidateQueries({ queryKey: ['evolutions', clinicId] });
      setDeletingEvolution(null);
    },
    onError: (err: any) => {
      toast.error('Erro ao remover prontuário', err.response?.data?.message?.toString());
    },
  });

  const filteredEvolutions = useMemo(() => {
    if (!evolutions) return evolutions;
    if (!searchQuery.trim()) return evolutions;
    const q = searchQuery.toLowerCase();
    return evolutions.filter((e) =>
      [e.findings, e.diagnosis, e.treatment, e.notes].some((field) => field?.toLowerCase().includes(q))
    );
  }, [evolutions, searchQuery]);

  const canCreate = user?.role && (
    user.role === UserRole.PROFESSIONAL ||
    user.role === UserRole.CLINIC_OWNER ||
    user.role === UserRole.ADMIN ||
    user.role === UserRole.RECEPTIONIST
  );

  const openCreate = () => {
    setEditingEvolution(null);
    setFormOpen(true);
  };

  const openEdit = (evolution: Evolution) => {
    setEditingEvolution(evolution);
    setFormOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Prontuários"
        icon={FileText}
        actions={
          canCreate && (
            <Button onClick={openCreate}>
              <Plus aria-hidden="true" />
              Novo Prontuário
            </Button>
          )
        }
      />

      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-5 w-5 text-fg-subtle" />
            <Input
              placeholder="Buscar em achados, diagnóstico, tratamento..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        {isLoading ? (
          <CardGridSkeleton count={3} />
        ) : isError ? (
          <Card>
            <CardContent className="pt-6">
              <p className="text-center text-danger-600 dark:text-danger-400">Erro ao carregar prontuários. Tente novamente.</p>
            </CardContent>
          </Card>
        ) : filteredEvolutions?.length === 0 ? (
          <EmptyState icon={FileText} title="Nenhum prontuário encontrado" description="Ajuste os filtros ou cadastre um novo registro." />
        ) : (
          filteredEvolutions?.map((evolution) => (
            <Card key={evolution.id} className="transition-shadow hover:shadow-lg">
              <CardContent className="pt-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <h3 className="font-semibold text-fg mb-2">
                      Consulta em {new Date(evolution.evolutionDate).toLocaleDateString('pt-BR')}
                    </h3>
                    <div className="space-y-2 text-sm text-fg-muted">
                      {evolution.findings && (
                        <p><strong>Achados:</strong> {evolution.findings.substring(0, 200)}</p>
                      )}
                      {evolution.diagnosis && (
                        <p><strong>Diagnóstico:</strong> {evolution.diagnosis.substring(0, 200)}</p>
                      )}
                      {evolution.treatment && (
                        <p><strong>Tratamento:</strong> {evolution.treatment.substring(0, 200)}</p>
                      )}
                    </div>
                  </div>
                  {canCreate && (
                    <div className="flex gap-2 shrink-0">
                      <Button variant="outline" size="sm" onClick={() => openEdit(evolution)}>
                        Editar
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => setDeletingEvolution(evolution)}
                        aria-label="Excluir prontuário"
                      >
                        <Trash2 className="h-4 w-4 text-danger-600 dark:text-danger-400" />
                      </Button>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <EvolutionFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingEvolution(null); }}
        clinicId={clinicId}
        evolution={editingEvolution}
        onSuccess={() => queryClient.invalidateQueries({ queryKey: ['evolutions', clinicId] })}
      />

      <ConfirmDialog
        open={!!deletingEvolution}
        onClose={() => setDeletingEvolution(null)}
        onConfirm={() => deletingEvolution && deleteMutation.mutate(deletingEvolution.id)}
        title="Excluir prontuário"
        description="Tem certeza que deseja excluir este prontuário?"
        confirmLabel="Excluir"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
