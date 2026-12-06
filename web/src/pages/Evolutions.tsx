import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ChevronRight, ClipboardList, Search, Users } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { personName } from '../components/agenda/agendaModel';
import { useAuth } from '../hooks/useAuth';
import { patientsService } from '../services/patients.service';

const PAGE_SIZE = 50;

/** Entry point to the records: find the patient, open the record. */
export function EvolutionsPage() {
  const { user } = useAuth();
  const clinicId = user?.clinicId || '';
  const [query, setQuery] = useState('');

  const [search, setSearch] = useState('');

  // Typing settles for 250 ms before the server is asked.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  // Without a search: pages of 50 in name order. With one: the server's best 20
  // matches by name, CPF or phone. The whole patient list is never loaded.
  const browse = useInfiniteQuery({
    queryKey: ['patients', clinicId, 'pages'],
    queryFn: ({ pageParam }) => patientsService.page(clinicId, pageParam, PAGE_SIZE),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
      return last.items.length > 0 && loaded < last.total ? loaded : undefined;
    },
    enabled: !!clinicId && !search,
  });
  const found = useQuery({
    queryKey: ['patients', clinicId, 'search', search],
    queryFn: () => patientsService.search(clinicId, search),
    enabled: !!clinicId && !!search,
  });

  const { isLoading, isError } = search ? found : browse;
  const filtered = (search ? found.data : browse.data?.pages.flatMap((page) => page.items)) ?? [];
  const total = browse.data?.pages.at(-1)?.total ?? 0;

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

      {!search && filtered.length > 0 && (
        <div className="mt-6 flex flex-col items-center gap-3 text-sm text-fg-muted">
          <p aria-live="polite">
            Mostrando {filtered.length} de {total} pacientes
          </p>
          {browse.hasNextPage && (
            <Button variant="outline" onClick={() => browse.fetchNextPage()} loading={browse.isFetchingNextPage}>
              Carregar mais
            </Button>
          )}
        </div>
      )}
      {search && filtered.length >= 20 && (
        <p className="mt-6 text-center text-sm text-fg-muted">
          Mostrando os 20 primeiros resultados. Refine a busca para encontrar outros.
        </p>
      )}
    </div>
  );
}
