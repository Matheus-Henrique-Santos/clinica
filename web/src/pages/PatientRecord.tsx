import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ClipboardList, FileHeart, History, Plus, Stethoscope } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { Button } from '../components/ui/Button';
import { buttonVariants } from '../components/ui/buttonVariants';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { RecordCard } from '../components/records/RecordCard';
import { PatientChat } from '../components/records/PatientChat';
import type { ChatCitation } from '../services/ai.service';
import { RecordEditorModal, type RecordDraft } from '../components/records/RecordEditorModal';
import { useAuth } from '../hooks/useAuth';
import { appointmentsService } from '../services/appointments.service';
import { professionalsService } from '../services/professionals.service';
import { ASSESSMENT_FIELDS, recordsService, SOAP_FIELDS, type AccessLogEntry } from '../services/records.service';
import { toast } from '../store/toastStore';
import { UserRole } from '../types';
import type { Assessment, Evolution, RecordType } from '../types';
import { cn } from '../utils/cn';
import { formatCalendarDate, formatDateTime } from '../utils/datetime';

type Tab = 'evolutions' | 'assessments' | 'chat' | 'access';

type Editing =
  | { type: 'evolution'; appointmentId: string; record?: undefined }
  | { type: 'evolution'; record: Evolution; appointmentId?: undefined }
  | { type: 'assessment'; record?: Assessment };

const ACTION_LABELS: Record<AccessLogEntry['action'], string> = {
  view: 'abriu',
  create: 'criou',
  update: 'editou',
  sign: 'assinou',
  addendum: 'adicionou adendo em',
  delete: 'descartou',
};

function formatDay(date: string): string {
  return formatCalendarDate(date, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
}

function contentOf(record: object, keys: readonly string[]): RecordDraft {
  const source = record as Record<string, string | null>;
  return Object.fromEntries(keys.map((k) => [k, source[k] ?? '']));
}

/**
 * The patient's record: SOAP evolutions, assessments and, for the clinic
 * owner, who opened or changed it. Opening it is itself logged by the API.
 */
export function PatientRecordPage() {
  const { patientId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const clinicId = user?.clinicId || '';
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('evolutions');
  const navigate = useNavigate();
  const [editing, setEditing] = useState<Editing | null>(null);

  const isOwner = user?.role === UserRole.CLINIC_OWNER || user?.role === UserRole.ADMIN;

  const { data: record, isLoading, isError } = useQuery({
    queryKey: ['patient-record', clinicId, patientId],
    queryFn: () => recordsService.timeline(clinicId, patientId),
    enabled: !!clinicId && !!patientId,
  });
  const { data: professionals } = useQuery({
    queryKey: ['professionals', clinicId],
    queryFn: () => professionalsService.list(clinicId),
    enabled: !!clinicId,
  });
  const { data: accessLog } = useQuery({
    queryKey: ['patient-record-access', clinicId, patientId],
    queryFn: () => recordsService.accessLog(clinicId, patientId),
    enabled: !!clinicId && isOwner && tab === 'access',
  });

  // Writing needs a professional profile linked to the logged-in user.
  const me = useMemo(() => professionals?.find((p) => p.userId === user?.id), [professionals, user?.id]);

  // Coming from the agenda with ?appointment=: open the right editor, but
  // only for an appointment of this patient with the logged-in professional.
  const appointmentParam = searchParams.get('appointment');
  const { data: linkedAppointment, isFetched: appointmentChecked } = useQuery({
    queryKey: ['appointment', clinicId, appointmentParam],
    queryFn: () => appointmentsService.getById(clinicId, appointmentParam!),
    enabled: !!clinicId && !!appointmentParam,
    retry: false,
  });
  const fromAgenda: Editing | null = (() => {
    if (!appointmentParam || !record || !me || !linkedAppointment) return null;
    if (linkedAppointment.patientId !== patientId || linkedAppointment.professionalId !== me.id) return null;
    const existing = record.evolutions.find((e) => e.appointmentId === appointmentParam);
    if (!existing) return { type: 'evolution', appointmentId: appointmentParam };
    return existing.status === 'draft' ? { type: 'evolution', record: existing } : null;
  })();
  const editorState: Editing | null = editing ?? fromAgenda;

  const clearAppointmentParam = useCallback(() => {
    setSearchParams(
      (params) => {
        params.delete('appointment');
        return params;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  // Nothing to open (signed already, someone else's, another patient): drop
  // the parameter so the page behaves like a normal visit.
  const settled = !!appointmentParam && !!record && !!professionals && appointmentChecked;
  useEffect(() => {
    if (settled && !fromAgenda && !editing) {
      clearAppointmentParam();
    }
  }, [settled, fromAgenda, editing, clearAppointmentParam]);

  const closeEditor = () => {
    setEditing(null);
    if (appointmentParam) clearAppointmentParam();
  };

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['patient-record', clinicId, patientId] });
    void queryClient.invalidateQueries({ queryKey: ['patient-record-access', clinicId, patientId] });
  };

  const save = async (draft: RecordDraft) => {
    if (!editorState) return;
    if (editorState.type === 'evolution' && editorState.appointmentId) {
      await recordsService.createEvolution(clinicId, editorState.appointmentId, draft);
      toast.success('Evolução salva como rascunho');
    } else if (editorState.type === 'assessment' && !editorState.record) {
      await recordsService.createAssessment(clinicId, patientId, draft);
      toast.success('Avaliação salva como rascunho');
    } else if (editorState.record) {
      await recordsService.update(clinicId, editorState.type, editorState.record.id, draft);
      toast.success('Rascunho atualizado');
    }
    await refresh();
  };

  const actions = (type: RecordType, id: string) => ({
    onSign: async () => {
      await recordsService.sign(clinicId, type, id);
      toast.success('Registro assinado');
      await refresh();
    },
    onDiscard: async () => {
      await recordsService.discard(clinicId, type, id);
      toast.success('Rascunho descartado');
      await refresh();
    },
    onAddendum: async (text: string) => {
      await recordsService.addAddendum(clinicId, type, id, text);
      toast.success('Adendo registrado');
      await refresh();
    },
  });

  // A citation opens its tab and brings the cited entry into view.
  const openSource = (citation: ChatCitation) => {
    if (citation.sourceType === 'schedule') {
      navigate('/appointments');
      return;
    }
    const target =
      citation.sourceType === 'addendum'
        ? `addendum-${citation.sourceId}`
        : `record-${citation.sourceId}`;
    const inAssessments =
      citation.sourceType === 'assessment' ||
      (citation.sourceType === 'addendum' &&
        record?.assessments.some((a) => a.addenda?.some((ad) => ad.id === citation.sourceId)));
    setTab(inAssessments ? 'assessments' : 'evolutions');
    requestAnimationFrame(() => {
      const element = document.getElementById(target);
      element?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      element?.focus?.({ preventScroll: true });
    });
  };

  const patientName = record ? `${record.patient.firstName} ${record.patient.lastName ?? ''}`.trim() : 'Prontuário';
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'evolutions', label: 'Evoluções', count: record?.evolutions.length },
    { id: 'assessments', label: 'Avaliações', count: record?.assessments.length },
    ...(me ? [{ id: 'chat' as const, label: 'Assistente' }] : []),
    ...(isOwner ? [{ id: 'access' as const, label: 'Acessos' }] : []),
  ];

  return (
    <div>
      <Link to="/evolutions" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'mb-3 -ml-2')}>
        <ArrowLeft aria-hidden="true" />
        Prontuários
      </Link>
      <PageHeader
        title={patientName}
        description={
          [record?.patient.diagnosis, record?.patient.healthInsurance && `Convênio: ${record.patient.healthInsurance}`]
            .filter(Boolean)
            .join(' · ') || undefined
        }
        icon={FileHeart}
        actions={
          me ? (
            <Button onClick={() => setEditing({ type: 'assessment' })}>
              <Plus aria-hidden="true" />
              Nova avaliação
            </Button>
          ) : undefined
        }
      />

      <div role="tablist" aria-label="Seções do prontuário" className="mb-5 inline-flex rounded-control bg-surface-muted p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={cn(
              'rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus',
              tab === t.id ? 'bg-surface text-fg shadow-sm' : 'text-fg-muted hover:text-fg',
            )}
          >
            {t.label}
            {t.count !== undefined && <span className="ml-1.5 text-xs text-fg-subtle">{t.count}</span>}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="space-y-4">
        {isLoading ? (
          <CardGridSkeleton count={2} />
        ) : isError || !record ? (
          <Card className="p-6 text-center text-danger-700 dark:text-danger-300">Não foi possível abrir o prontuário.</Card>
        ) : tab === 'evolutions' ? (
          record.evolutions.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="Nenhuma evolução registrada"
              description="Registre a evolução a partir do atendimento na agenda."
            />
          ) : (
            record.evolutions.map((e) => (
              <RecordCard
                key={e.id}
                anchorId={`record-${e.id}`}
                heading={formatDay(e.evolutionDate)}
                subheading={e.professionalName ?? undefined}
                status={e.status}
                signedAt={e.signedAt}
                integrity={e.integrity}
                addenda={e.addenda}
                sections={SOAP_FIELDS.map((f) => ({ key: f.key, label: f.label, letter: f.letter, value: e[f.key] }))}
                isAuthor={!!me && e.professionalId === me.id}
                canWrite={!!me}
                onEdit={() => setEditing({ type: 'evolution', record: e })}
                {...actions('evolution', e.id)}
              />
            ))
          )
        ) : tab === 'chat' ? (
          <PatientChat clinicId={clinicId} patientId={patientId} onOpenSource={openSource} aiOptOut={record.patient.aiOptOut} />
        ) : tab === 'assessments' ? (
          record.assessments.length === 0 ? (
            <EmptyState icon={Stethoscope} title="Nenhuma avaliação registrada" description="Comece pela avaliação inicial do paciente." />
          ) : (
            record.assessments.map((a) => (
              <RecordCard
                key={a.id}
                anchorId={`record-${a.id}`}
                heading={`${a.kind === 'initial' ? 'Avaliação inicial' : 'Reavaliação'} · ${formatDay(a.assessmentDate)}`}
                subheading={a.professionalName ?? undefined}
                status={a.status}
                signedAt={a.signedAt}
                integrity={a.integrity}
                addenda={a.addenda}
                sections={ASSESSMENT_FIELDS.map((f) => ({ key: f.key, label: f.label, value: a[f.key] }))}
                isAuthor={!!me && a.professionalId === me.id}
                canWrite={!!me}
                onEdit={() => setEditing({ type: 'assessment', record: a })}
                {...actions('assessment', a.id)}
              />
            ))
          )
        ) : (
          <Card className="overflow-hidden">
            <div className="flex items-center gap-2 border-b border-line px-5 py-3 text-sm text-fg-muted">
              <History className="size-4" aria-hidden="true" />
              Últimos acessos ao prontuário (LGPD)
            </div>
            <ol className="divide-y divide-line">
              {(accessLog ?? []).map((entry) => (
                <li key={entry.id} className="flex flex-wrap justify-between gap-2 px-5 py-2.5 text-sm">
                  <span className="text-fg">
                    <strong className="font-semibold">{entry.userName ?? 'Usuário removido'}</strong> {ACTION_LABELS[entry.action]}{' '}
                    {entry.recordType === 'evolution' ? 'uma evolução' : entry.recordType === 'assessment' ? 'uma avaliação' : 'o prontuário'}
                  </span>
                  <time className="tabular-nums text-fg-subtle" dateTime={entry.createdAt}>
                    {formatDateTime(entry.createdAt)}
                  </time>
                </li>
              ))}
            </ol>
          </Card>
        )}
      </div>

      <RecordEditorModal
        open={!!editorState}
        onClose={closeEditor}
        variant={editorState?.type ?? 'evolution'}
        title={
          editorState?.type === 'assessment'
            ? editorState.record
              ? 'Editar avaliação'
              : 'Nova avaliação'
            : editorState?.record
              ? 'Editar evolução'
              : 'Registrar evolução'
        }
        description={editorState?.type === 'evolution' ? 'Formato SOAP: Subjetivo, Objetivo, Avaliação e Plano.' : undefined}
        initial={
          editorState?.record
            ? {
                ...contentOf(editorState.record, (editorState.type === 'evolution' ? SOAP_FIELDS : ASSESSMENT_FIELDS).map((f) => f.key)),
                ...(editorState.type === 'assessment' && {
                  kind: editorState.record.kind,
                  assessmentDate: editorState.record.assessmentDate,
                }),
              }
            : undefined
        }
        onSave={save}
        assistant={me ? { clinicId, patientId, aiOptOut: record?.patient.aiOptOut } : undefined}
      />
    </div>
  );
}
