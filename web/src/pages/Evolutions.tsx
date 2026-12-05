import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, NotebookPen, Plus } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { Button } from '../components/ui/Button';
import { Card, CardContent } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Field } from '../components/ui/Field';
import { Select } from '../components/ui/Select';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { EvolutionFormModal } from '../components/clinical/EvolutionFormModal';
import { EvolutionCard } from '../components/clinical/RecordCards';
import { useAuth } from '../hooks/useAuth';
import { useMyProfessional } from '../hooks/useMyProfessional';
import { evolutionsService } from '../services/evolutions.service';
import { patientsService } from '../services/patients.service';
import type { Evolution, RecordStatus } from '../types';

const STATUS_FILTERS: { value: '' | RecordStatus; label: string }[] = [
  { value: '', label: 'Todas' },
  { value: 'draft', label: 'Meus rascunhos' },
  { value: 'signed', label: 'Assinadas' },
];

/**
 * Latest session notes of the clinic. Drafts are private to their author,
 * so "Meus rascunhos" is the professional's to-do list.
 */
export function EvolutionsPage() {
  const { user } = useAuth();
  const clinicId = user?.clinicId ?? '';
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<'' | RecordStatus>('');
  const [patientId, setPatientId] = useState('');
  const [form, setForm] = useState<{ open: boolean; evolution: Evolution | null }>({ open: false, evolution: null });

  const filters = { status: status || undefined, patientId: patientId || undefined };
  const { data: evolutions, isLoading, isError } = useQuery({
    queryKey: ['evolutions', clinicId, filters],
    queryFn: () => evolutionsService.list(clinicId, filters),
    enabled: !!clinicId,
  });
  const { data: patients } = useQuery({
    queryKey: ['patients', clinicId],
    queryFn: () => patientsService.list(clinicId),
    enabled: !!clinicId,
  });

  const patientName = useMemo(
    () => new Map(patients?.map((p) => [p.id, `${p.firstName} ${p.lastName ?? ''}`.trim()])),
    [patients],
  );
  const { professional } = useMyProfessional(clinicId, user?.id);
  const writes = !!professional;

  return (
    <div>
      <PageHeader
        title="Prontuários"
        description="Evoluções SOAP das sessões. Assinadas não mudam; correções entram como adendo."
        icon={FileText}
        actions={
          writes && (
            <Button onClick={() => setForm({ open: true, evolution: null })}>
              <Plus aria-hidden="true" />
              Nova evolução
            </Button>
          )
        }
      />

      <Card className="mb-6">
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-[1fr_16rem]">
          <Field label="Paciente">
            <Select value={patientId} onChange={(e) => setPatientId(e.target.value)}>
              <option value="">Todos os pacientes</option>
              {patients?.map((p) => (
                <option key={p.id} value={p.id}>
                  {patientName.get(p.id)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Situação">
            <Select value={status} onChange={(e) => setStatus(e.target.value as '' | RecordStatus)}>
              {STATUS_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </Select>
          </Field>
        </CardContent>
      </Card>

      <div className="space-y-4">
        {isLoading ? (
          <CardGridSkeleton count={3} className="md:grid-cols-1 lg:grid-cols-1" />
        ) : isError ? (
          <Card>
            <CardContent className="pt-6">
              <p role="alert" className="text-center text-danger-600 dark:text-danger-400">
                Erro ao carregar as evoluções. Tente novamente.
              </p>
            </CardContent>
          </Card>
        ) : !evolutions?.length ? (
          <EmptyState
            icon={NotebookPen}
            title="Nenhuma evolução encontrada"
            description="Ajuste os filtros ou registre a evolução de uma sessão atendida."
          />
        ) : (
          evolutions.map((evolution) => (
            <div key={evolution.id} className="space-y-1">
              <EvolutionCard
                evolution={evolution}
                patientName={patientName.get(evolution.patientId)}
                clinicId={clinicId}
                currentUserId={user?.id}
                canAddAddendum={writes}
                onEdit={() => setForm({ open: true, evolution })}
              />
              <Link
                to={`/patients/${evolution.patientId}/record`}
                className="ml-1 inline-block rounded text-sm font-medium text-primary-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-primary-300"
              >
                Abrir prontuário completo
              </Link>
            </div>
          ))
        )}
      </div>

      <EvolutionFormModal
        open={form.open}
        onClose={() => setForm({ open: false, evolution: null })}
        clinicId={clinicId}
        currentUserId={user?.id}
        evolution={form.evolution}
        onSaved={() => queryClient.invalidateQueries({ queryKey: ['evolutions', clinicId] })}
      />
    </div>
  );
}
