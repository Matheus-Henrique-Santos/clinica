import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, UserRound, UserX } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card, CardContent, CardDescription, CardTitle } from '../ui/Card';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import { Skeleton } from '../ui/Skeleton';
import { receptionistsService, type Receptionist } from '../../services/receptionists.service';
import { toast } from '../../store/toastStore';
import { ReceptionistFormModal } from './ReceptionistFormModal';
import { TempPasswordModal, type Credentials } from './TempPasswordModal';

const fullName = (person: Receptionist) => `${person.firstName} ${person.lastName}`;

export function ReceptionSection({ clinicId }: { clinicId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ['receptionists', clinicId];
  const [formOpen, setFormOpen] = useState(false);
  const [removing, setRemoving] = useState<Receptionist | null>(null);
  const [renewing, setRenewing] = useState<Receptionist | null>(null);
  const [credentials, setCredentials] = useState<Credentials | null>(null);

  const { data: people, isLoading, isError } = useQuery({
    queryKey,
    queryFn: () => receptionistsService.list(clinicId),
    enabled: !!clinicId,
  });

  const show = (person: Receptionist, tempPassword: string) =>
    setCredentials({ name: fullName(person), email: person.email, tempPassword });

  const remove = useMutation({
    mutationFn: (person: Receptionist) => receptionistsService.remove(clinicId, person.id),
    onSuccess: () => toast.success('Acesso removido'),
    onError: (err: any) => toast.error('Erro ao remover acesso', err.response?.data?.message?.toString()),
    onSettled: () => {
      setRemoving(null);
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const renew = useMutation({
    mutationFn: (person: Receptionist) => receptionistsService.resetPassword(clinicId, person.id),
    onSuccess: ({ tempPassword }, person) => show(person, tempPassword),
    onError: (err: any) => toast.error('Erro ao gerar senha', err.response?.data?.message?.toString()),
    onSettled: () => setRenewing(null),
  });

  return (
    <section aria-labelledby="reception-title">
      <Card>
        <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle id="reception-title">Recepção</CardTitle>
            <CardDescription className="mt-1">
              Quem cuida da agenda e do cadastro de pacientes, sem ver prontuários nem faturamento.
            </CardDescription>
          </div>
          <Button onClick={() => setFormOpen(true)}>
            <Plus aria-hidden="true" />
            Novo acesso
          </Button>
        </div>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-16 w-full" aria-label="Carregando" />
          ) : isError ? (
            <p className="text-sm text-danger-600 dark:text-danger-400">Erro ao carregar a recepção. Tente novamente.</p>
          ) : people?.length === 0 ? (
            <EmptyState
              icon={UserRound}
              title="Ninguém na recepção ainda"
              description="Crie um acesso para quem marca consultas e cadastra pacientes."
            />
          ) : (
            <ul className="divide-y divide-line">
              {people?.map((person) => (
                <li key={person.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-medium text-fg">{fullName(person)}</p>
                    <p className="break-all text-sm text-fg-muted">{person.email}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setRenewing(person)}
                      aria-label={`Gerar nova senha para ${fullName(person)}`}
                    >
                      <KeyRound aria-hidden="true" />
                      Nova senha
                    </Button>
                    <Button
                      variant="danger-soft"
                      size="sm"
                      onClick={() => setRemoving(person)}
                      aria-label={`Remover acesso de ${fullName(person)}`}
                    >
                      <UserX aria-hidden="true" />
                      Remover
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <ReceptionistFormModal
        open={formOpen}
        clinicId={clinicId}
        onClose={() => setFormOpen(false)}
        onCreated={(created) => {
          queryClient.invalidateQueries({ queryKey });
          if (created.tempPassword) show(created, created.tempPassword);
          else toast.success('Acesso liberado', `${fullName(created)} já tinha conta e entra com a senha de sempre.`);
        }}
      />
      <TempPasswordModal credentials={credentials} onClose={() => setCredentials(null)} />
      <ConfirmDialog
        open={!!renewing}
        onClose={() => setRenewing(null)}
        onConfirm={() => renewing && renew.mutate(renewing)}
        title="Gerar nova senha"
        description={`A senha atual de ${renewing ? fullName(renewing) : ''} deixa de funcionar.`}
        confirmLabel="Gerar senha"
        isLoading={renew.isPending}
      />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing)}
        title="Remover acesso"
        description={`${removing ? fullName(removing) : ''} deixa de ver a agenda e os pacientes na hora, mesmo com o sistema aberto.`}
        confirmLabel="Remover"
        isLoading={remove.isPending}
      />
    </section>
  );
}
