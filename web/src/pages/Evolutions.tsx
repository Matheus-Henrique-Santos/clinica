import { useState, useMemo } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { FileText, Plus, Search, Trash2 } from 'lucide-react';
import { Card, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EvolutionFormModal } from '../components/evolutions/EvolutionFormModal';
import { useAuth } from '../hooks/useAuth';
import { evolutionsService } from '../services/evolutions.service';
import { toast } from '../store/toastStore';
import { UserRole } from '../types';
import type { Evolution } from '../types';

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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-3">
          <FileText className="h-8 w-8 text-blue-600 dark:text-blue-400" />
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            Prontuários
          </h1>
        </div>
        {canCreate && (
          <Button onClick={openCreate}>
            <Plus className="h-5 w-5 mr-2" />
            Novo Prontuário
          </Button>
        )}
      </div>

      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-5 w-5 text-slate-400" />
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
          <Card>
            <CardContent className="pt-6">
              <p className="text-center text-slate-600 dark:text-slate-400">Carregando prontuários...</p>
            </CardContent>
          </Card>
        ) : isError ? (
          <Card>
            <CardContent className="pt-6">
              <p className="text-center text-red-600 dark:text-red-400">Erro ao carregar prontuários. Tente novamente.</p>
            </CardContent>
          </Card>
        ) : filteredEvolutions?.length === 0 ? (
          <Card>
            <CardContent className="pt-6">
              <p className="text-center text-slate-600 dark:text-slate-400">Nenhum prontuário encontrado</p>
            </CardContent>
          </Card>
        ) : (
          filteredEvolutions?.map((evolution) => (
            <Card key={evolution.id} className="hover:shadow-md transition-shadow">
              <CardContent className="pt-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <h3 className="font-semibold text-slate-900 dark:text-white mb-2">
                      Consulta em {new Date(evolution.evolutionDate).toLocaleDateString('pt-BR')}
                    </h3>
                    <div className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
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
                        <Trash2 className="h-4 w-4 text-red-600 dark:text-red-400" />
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
