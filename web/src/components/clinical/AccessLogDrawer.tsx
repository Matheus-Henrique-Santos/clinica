import { useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { Drawer } from '../ui/Drawer';
import { EmptyState } from '../ui/EmptyState';
import { Skeleton } from '../ui/Skeleton';
import { clinicalRecordsService } from '../../services/clinicalRecords.service';
import { formatDateTime } from './format';
import { describeAccess } from './labels';

/** LGPD trail of who opened or changed a patient's chart (owner only). */
export function AccessLogDrawer({
  open,
  onClose,
  clinicId,
  patientId,
}: {
  open: boolean;
  onClose: () => void;
  clinicId: string;
  patientId: string;
}) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['patient-access-log', clinicId, patientId],
    queryFn: () => clinicalRecordsService.accessLog(clinicId, patientId),
    enabled: open,
  });

  return (
    <Drawer open={open} onClose={onClose} title="Trilha de acesso" description="Quem abriu ou alterou este prontuário (últimos 200 registros).">
      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      ) : isError ? (
        <p role="alert" className="text-sm text-danger-600 dark:text-danger-400">
          Não foi possível carregar a trilha de acesso.
        </p>
      ) : !data?.length ? (
        <EmptyState icon={History} title="Nenhum acesso registrado" />
      ) : (
        <ol className="space-y-3">
          {data.map((entry) => (
            <li key={entry.id} className="rounded-control border border-line p-3">
              <p className="text-sm text-fg">
                <strong>{entry.userName || 'Usuário removido'}</strong> {describeAccess(entry)}
              </p>
              <p className="text-xs text-fg-subtle">{formatDateTime(entry.createdAt)}</p>
            </li>
          ))}
        </ol>
      )}
    </Drawer>
  );
}
