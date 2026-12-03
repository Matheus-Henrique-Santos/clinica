import { useState } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { Plus, Briefcase, Trash2 } from 'lucide-react';
import { Card, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { ProfessionalFormModal } from '../components/professionals/ProfessionalFormModal';
import { useAuth } from '../hooks/useAuth';
import { professionalsService } from '../services/professionals.service';
import { toast } from '../store/toastStore';
import type { Professional } from '../types';

export function ProfessionalsPage() {
  const { user } = useAuth();
  const clinicId = user?.clinicId || '';
  const queryClient = useQueryClient();

  const [formOpen, setFormOpen] = useState(false);
  const [editingProfessional, setEditingProfessional] = useState<Professional | null>(null);
  const [deletingProfessional, setDeletingProfessional] = useState<Professional | null>(null);

  const { data: professionals, isLoading, isError } = useQuery({
    queryKey: ['professionals', clinicId],
    queryFn: () => professionalsService.list(clinicId),
    enabled: !!clinicId,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => professionalsService.delete(clinicId, id),
    onSuccess: () => {
      toast.success('Profissional removido');
      queryClient.invalidateQueries({ queryKey: ['professionals', clinicId] });
      setDeletingProfessional(null);
    },
    onError: (err: any) => {
      toast.error('Erro ao remover profissional', err.response?.data?.message?.toString());
    },
  });

  const openCreate = () => {
    setEditingProfessional(null);
    setFormOpen(true);
  };

  const openEdit = (professional: Professional) => {
    setEditingProfessional(professional);
    setFormOpen(true);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-3">
          <Briefcase className="h-8 w-8 text-blue-600 dark:text-blue-400" />
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            Profissionais
          </h1>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-5 w-5 mr-2" />
          Novo Profissional
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {isLoading ? (
          <Card>
            <CardContent className="pt-6">
              <p className="text-center text-slate-600 dark:text-slate-400">Carregando profissionais...</p>
            </CardContent>
          </Card>
        ) : isError ? (
          <Card className="md:col-span-2 lg:col-span-3">
            <CardContent className="pt-6">
              <p className="text-center text-red-600 dark:text-red-400">Erro ao carregar profissionais. Tente novamente.</p>
            </CardContent>
          </Card>
        ) : professionals?.length === 0 ? (
          <Card className="md:col-span-2 lg:col-span-3">
            <CardContent className="pt-6">
              <p className="text-center text-slate-600 dark:text-slate-400">Nenhum profissional encontrado</p>
            </CardContent>
          </Card>
        ) : (
          professionals?.map((professional) => (
            <Card key={professional.id} className="hover:shadow-md transition-shadow">
              <CardContent className="pt-6">
                <h3 className="font-semibold text-slate-900 dark:text-white mb-1">
                  {professional.firstName} {professional.lastName}
                </h3>
                <p className="text-sm text-blue-600 dark:text-blue-400 font-medium mb-3">
                  {professional.specialty}
                </p>
                <div className="space-y-1 text-sm text-slate-600 dark:text-slate-400 mb-4">
                  <p>📧 {professional.email}</p>
                  <p>📱 {professional.phone}</p>
                  {professional.licenseNumber && <p>🏥 CREFITO: {professional.licenseNumber}</p>}
                  <p>⏰ {professional.workStartTime} - {professional.workEndTime}</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" className="flex-1" onClick={() => openEdit(professional)}>
                    Ver Detalhes
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => setDeletingProfessional(professional)}
                    aria-label="Excluir profissional"
                  >
                    <Trash2 className="h-4 w-4 text-red-600 dark:text-red-400" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <ProfessionalFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        clinicId={clinicId}
        professional={editingProfessional}
        onSuccess={() => queryClient.invalidateQueries({ queryKey: ['professionals', clinicId] })}
      />

      <ConfirmDialog
        open={!!deletingProfessional}
        onClose={() => setDeletingProfessional(null)}
        onConfirm={() => deletingProfessional && deleteMutation.mutate(deletingProfessional.id)}
        title="Excluir profissional"
        description={`Tem certeza que deseja excluir ${deletingProfessional?.firstName} ${deletingProfessional?.lastName}?`}
        confirmLabel="Excluir"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
