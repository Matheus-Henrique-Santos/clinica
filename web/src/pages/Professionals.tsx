import { useState } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { Plus, Briefcase, CalendarOff, KeyRound, Trash2 } from 'lucide-react';
import { Card, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { TempPasswordModal, type Credentials } from '../components/ui/TempPasswordModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { ProfessionalFormModal } from '../components/professionals/ProfessionalFormModal';
import { TimeOffModal } from '../components/professionals/TimeOffModal';
import { useAuth } from '../hooks/useAuth';
import { professionalsService } from '../services/professionals.service';
import { toast } from '../store/toastStore';
import { UserRole, type Professional } from '../types';
import { PageHeader } from '../components/layout/PageHeader';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';

export function ProfessionalsPage() {
  const { user } = useAuth();
  const clinicId = user?.clinicId || '';
  // Only the owner may change the team; the API answers 403 to the others.
  const isOwner = user?.role === UserRole.CLINIC_OWNER;
  // Absences: owner and reception manage everyone's, a professional their own. The rest only reads.
  const mayManageTimeOff = (professional: Professional) =>
    isOwner || user?.role === UserRole.RECEPTIONIST || (!!professional.userId && professional.userId === user?.id);
  const queryClient = useQueryClient();

  const [formOpen, setFormOpen] = useState(false);
  const [editingProfessional, setEditingProfessional] = useState<Professional | null>(null);
  const [renewing, setRenewing] = useState<Professional | null>(null);
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [timeOffOf, setTimeOffOf] = useState<Professional | null>(null);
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

  const renew = useMutation({
    mutationFn: (professional: Professional) => professionalsService.resetPassword(clinicId, professional.id),
    onSuccess: ({ email, tempPassword }, professional) =>
      setCredentials({
        name: `${professional.firstName} ${professional.lastName}`,
        email,
        tempPassword,
      }),
    onError: (err: any) => toast.error('Erro ao gerar senha', err.response?.data?.message?.toString()),
    onSettled: () => setRenewing(null),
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
    <div>
      <PageHeader
        title="Profissionais"
        icon={Briefcase}
        actions={
          isOwner && (
            <Button onClick={openCreate}>
              <Plus aria-hidden="true" />
              Novo Profissional
            </Button>
          )
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {isLoading ? (
          <CardGridSkeleton count={3} className="md:col-span-2 lg:col-span-3" />
        ) : isError ? (
          <Card className="md:col-span-2 lg:col-span-3">
            <CardContent className="pt-6">
              <p className="text-center text-danger-600 dark:text-danger-400">Erro ao carregar profissionais. Tente novamente.</p>
            </CardContent>
          </Card>
        ) : professionals?.length === 0 ? (
          <EmptyState icon={Briefcase} title="Nenhum profissional na equipe" description={isOwner ? 'Cadastre quem atende na clínica para abrir a agenda.' : 'O dono da clínica cadastra quem atende.'} className="md:col-span-2 lg:col-span-3" />
        ) : (
          professionals?.map((professional) => (
            <Card key={professional.id} className="transition-shadow hover:shadow-lg">
              <CardContent className="pt-6">
                <h3 className="font-semibold text-fg mb-1">
                  {professional.firstName} {professional.lastName}
                </h3>
                <p className="text-sm text-primary-700 dark:text-primary-400 font-medium mb-3">
                  {professional.specialty}
                </p>
                <div className="space-y-1 text-sm text-fg-muted mb-4">
                  <p>📧 {professional.email}</p>
                  {professional.phone && <p>📱 {professional.phone}</p>}
                  {professional.licenseNumber && <p>🏥 CREFITO: {professional.licenseNumber}</p>}
                  <p>⏰ {professional.workStartTime} - {professional.workEndTime}</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => setTimeOffOf(professional)}
                  aria-label={`Ausências de ${professional.firstName} ${professional.lastName}`}
                >
                  <CalendarOff aria-hidden="true" />
                  Ausências
                </Button>
                {isOwner && (
                  <div className="mt-2 flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1" onClick={() => openEdit(professional)}>
                      Ver Detalhes
                    </Button>
                    {professional.userId && professional.userId !== user?.id && (
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => setRenewing(professional)}
                        aria-label={`Gerar nova senha para ${professional.firstName} ${professional.lastName}`}
                        title="Gerar nova senha"
                      >
                        <KeyRound aria-hidden="true" />
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="icon"
                      title="Excluir"
                      onClick={() => setDeletingProfessional(professional)}
                      aria-label={`Excluir ${professional.firstName} ${professional.lastName}`}
                    >
                      <Trash2 className="h-4 w-4 text-danger-600 dark:text-danger-400" />
                    </Button>
                  </div>
                )}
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
        onPassword={setCredentials}
      />

      <TimeOffModal
        clinicId={clinicId}
        professional={timeOffOf}
        mayManage={!!timeOffOf && mayManageTimeOff(timeOffOf)}
        onClose={() => setTimeOffOf(null)}
      />

      <TempPasswordModal credentials={credentials} onClose={() => setCredentials(null)} />
      <ConfirmDialog
        open={!!renewing}
        onClose={() => setRenewing(null)}
        onConfirm={() => renewing && renew.mutate(renewing)}
        title="Gerar nova senha"
        description={`A senha atual de ${renewing?.firstName} ${renewing?.lastName} deixa de funcionar e quem estiver com ela aberta sai do sistema.`}
        confirmLabel="Gerar senha"
        isLoading={renew.isPending}
      />

      <ConfirmDialog
        open={!!deletingProfessional}
        onClose={() => setDeletingProfessional(null)}
        onConfirm={() => deletingProfessional && deleteMutation.mutate(deletingProfessional.id)}
        title="Excluir profissional"
        description={`${deletingProfessional?.firstName} ${deletingProfessional?.lastName} sai da equipe e perde o acesso na hora. As sessões e os prontuários continuam guardados.`}
        confirmLabel="Excluir"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
