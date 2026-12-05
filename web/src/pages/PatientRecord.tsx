import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ClipboardPlus, FileHeart, History, NotebookPen } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { Button } from '../components/ui/Button';
import { Card, CardContent } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { AssessmentFormModal } from '../components/clinical/AssessmentFormModal';
import { EvolutionFormModal } from '../components/clinical/EvolutionFormModal';
import { AccessLogDrawer } from '../components/clinical/AccessLogDrawer';
import { AssessmentCard, EvolutionCard } from '../components/clinical/RecordCards';
import { formatCalendarDate } from '../components/clinical/format';
import { useAuth } from '../hooks/useAuth';
import { useMyProfessional } from '../hooks/useMyProfessional';
import { clinicalRecordsService } from '../services/clinicalRecords.service';
import { apiErrorMessage } from '../utils/apiError';
import { UserRole, type Evolution, type PatientAssessment } from '../types';

type Tab = 'evolutions' | 'assessments';

/** One patient's chart: assessments, SOAP evolutions and the access trail. */
export function PatientRecordPage() {
  const { patientId = '' } = useParams();
  const { user } = useAuth();
  const clinicId = user?.clinicId ?? '';
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<Tab>('evolutions');
  const [editingEvolution, setEditingEvolution] = useState<Evolution | null>(null);
  const [assessmentForm, setAssessmentForm] = useState<{ open: boolean; assessment: PatientAssessment | null }>({
    open: false,
    assessment: null,
  });
  const [trailOpen, setTrailOpen] = useState(false);

  const { data: chart, isLoading, error } = useQuery({
    queryKey: ['patient-chart', clinicId, patientId],
    queryFn: () => clinicalRecordsService.chart(clinicId, patientId),
    enabled: !!clinicId && !!patientId,
  });

  const isOwner = user?.role === UserRole.CLINIC_OWNER || user?.role === UserRole.ADMIN;
  const { professional } = useMyProfessional(clinicId, user?.id);
  const writes = !!professional;
  const refreshChart = () => queryClient.invalidateQueries({ queryKey: ['patient-chart', clinicId, patientId] });

  const name = chart ? `${chart.patient.firstName} ${chart.patient.lastName ?? ''}`.trim() : 'Prontuário';
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'evolutions', label: 'Evoluções', count: chart?.evolutions.length },
    { id: 'assessments', label: 'Avaliações', count: chart?.assessments.length },
  ];

  return (
    <div>
      <Link
        to="/patients"
        className="mb-4 inline-flex items-center gap-1.5 rounded-control text-sm font-medium text-fg-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Pacientes
      </Link>

      <PageHeader
        title={name}
        description={
          chart?.patient.dateOfBirth
            ? `Nascimento: ${formatCalendarDate(chart.patient.dateOfBirth)}`
            : 'Prontuário do paciente'
        }
        icon={FileHeart}
        actions={
          <div className="flex flex-wrap gap-2">
            {isOwner && (
              <Button variant="outline" onClick={() => setTrailOpen(true)}>
                <History aria-hidden="true" />
                Trilha de acesso
              </Button>
            )}
            {writes && (
              <Button onClick={() => setAssessmentForm({ open: true, assessment: null })}>
                <ClipboardPlus aria-hidden="true" />
                Nova avaliação
              </Button>
            )}
          </div>
        }
      />

      {error ? (
        <Card>
          <CardContent className="pt-6">
            <p role="alert" className="text-center text-danger-600 dark:text-danger-400">
              {apiErrorMessage(error, 'Não foi possível abrir o prontuário.')}
            </p>
          </CardContent>
        </Card>
      ) : isLoading || !chart ? (
        <CardGridSkeleton count={2} className="md:grid-cols-1 lg:grid-cols-1" />
      ) : (
        <>
          <div role="tablist" aria-label="Seções do prontuário" className="mb-4 inline-flex rounded-control bg-surface-muted p-1">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`tab-${item.id}`}
                aria-selected={tab === item.id}
                aria-controls={`panel-${item.id}`}
                tabIndex={tab === item.id ? 0 : -1}
                onClick={() => setTab(item.id)}
                onKeyDown={(event) => {
                  const index = tabs.indexOf(item);
                  const target =
                    event.key === 'ArrowRight'
                      ? tabs[(index + 1) % tabs.length]
                      : event.key === 'ArrowLeft'
                        ? tabs[(index - 1 + tabs.length) % tabs.length]
                        : event.key === 'Home'
                          ? tabs[0]
                          : event.key === 'End'
                            ? tabs[tabs.length - 1]
                            : null;
                  if (!target) return;
                  event.preventDefault();
                  setTab(target.id);
                  document.getElementById(`tab-${target.id}`)?.focus();
                }}
                className={
                  'rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ' +
                  (tab === item.id ? 'bg-surface text-fg shadow-card' : 'text-fg-muted hover:text-fg')
                }
              >
                {item.label}
                <span className="ml-1.5 tabular-nums text-fg-subtle">{item.count}</span>
              </button>
            ))}
          </div>

          <section
            id="panel-evolutions"
            role="tabpanel"
            aria-labelledby="tab-evolutions"
            hidden={tab !== 'evolutions'}
            className="space-y-4"
          >
            {chart.evolutions.length === 0 ? (
              <EmptyState
                icon={NotebookPen}
                title="Nenhuma evolução registrada"
                description="As evoluções são escritas a partir das sessões, na página de Prontuários."
              />
            ) : (
              chart.evolutions.map((evolution) => (
                <EvolutionCard
                  key={evolution.id}
                  evolution={evolution}
                  clinicId={clinicId}
                  currentUserId={user?.id}
                  canAddAddendum={writes}
                  onEdit={() => setEditingEvolution(evolution)}
                />
              ))
            )}
          </section>
          <section
            id="panel-assessments"
            role="tabpanel"
            aria-labelledby="tab-assessments"
            hidden={tab !== 'assessments'}
            className="space-y-4"
          >
            {chart.assessments.length === 0 ? (
              <EmptyState
                icon={ClipboardPlus}
                title="Nenhuma avaliação registrada"
                description="Registre a anamnese e o exame físico na primeira sessão."
              />
            ) : (
              chart.assessments.map((assessment) => (
                <AssessmentCard
                  key={assessment.id}
                  assessment={assessment}
                  clinicId={clinicId}
                  currentUserId={user?.id}
                  canAddAddendum={writes}
                  onEdit={() => setAssessmentForm({ open: true, assessment })}
                />
              ))
            )}
          </section>
        </>
      )}

      <EvolutionFormModal
        open={!!editingEvolution}
        onClose={() => setEditingEvolution(null)}
        clinicId={clinicId}
        currentUserId={user?.id}
        evolution={editingEvolution}
        onSaved={() => refreshChart()}
      />
      <AssessmentFormModal
        open={assessmentForm.open}
        onClose={() => setAssessmentForm({ open: false, assessment: null })}
        clinicId={clinicId}
        patientId={patientId}
        assessment={assessmentForm.assessment}
        onSaved={() => refreshChart()}
      />
      {isOwner && (
        <AccessLogDrawer open={trailOpen} onClose={() => setTrailOpen(false)} clinicId={clinicId} patientId={patientId} />
      )}
    </div>
  );
}
