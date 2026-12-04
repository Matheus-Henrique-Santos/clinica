import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, ClipboardList, Search, Users } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { matchesPatient, personName } from '../components/agenda/agendaModel';
import { useAuth } from '../hooks/useAuth';
import { patientsService } from '../services/patients.service';

/** Entry point to the records: find the patient, open the record. */
export function EvolutionsPage() {
  const { user } = useAuth();
  const clinicId = user?.clinicId || '';
  const [query, setQuery] = useState('');

  const { data: patients, isLoading, isError } = useQuery({
    queryKey: ['patients', clinicId],
    queryFn: () => patientsService.list(clinicId),
    enabled: !!clinicId,
  });

  const filtered = useMemo(
    () =>
      (patients ?? [])
        .filter((p) => p.isActive !== false && matchesPatient(p, query))
        .sort((a, b) => personName(a).localeCompare(personName(b), 'pt-BR')),
    [patients, query],
  );

  return (
    <div>
      <PageHeader
        title="Prontuários"
        description="Evoluções SOAP, avaliações e adendos. Todo acesso fica registrado."
        icon={ClipboardList}
      />

      <div className="relative mb-5 max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden="true" />
        <Input
          aria-label="Buscar paciente"
          placeholder="Buscar por nome, CPF ou telefone"
          className="pl-9"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {isLoading ? (
        <CardGridSkeleton count={3} />
      ) : isError ? (
        <Card className="p-6 text-center text-danger-700 dark:text-danger-300">Não foi possível carregar os pacientes.</Card>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Users} title="Nenhum paciente encontrado" description="Ajuste a busca ou cadastre o paciente." />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {filtered.map((p) => (
              <li key={p.id}>
                <Link
                  to={`/patients/${p.id}/record`}
                  className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-fg">{personName(p)}</span>
                    {p.diagnosis && <span className="block truncate text-sm text-fg-subtle">{p.diagnosis}</span>}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
