import { useQueryClient } from '@tanstack/react-query';
import { ClinicalRecordCard } from './ClinicalRecordCard';
import { ASSESSMENT_SECTIONS } from './labels';
import { formatCalendarDate } from './format';
import { evolutionsService } from '../../services/evolutions.service';
import { clinicalRecordsService } from '../../services/clinicalRecords.service';
import { toast } from '../../store/toastStore';
import type { Evolution, PatientAssessment } from '../../types';

interface CommonProps {
  clinicId: string;
  currentUserId?: string;
  canAddAddendum: boolean;
  onEdit: () => void;
}

/** Refreshes every view that shows chart entries after a change. */
function useRefreshChart(clinicId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['evolutions', clinicId] }),
      queryClient.invalidateQueries({ queryKey: ['patient-chart', clinicId] }),
    ]);
}

export function EvolutionCard({
  evolution,
  patientName,
  clinicId,
  ...props
}: CommonProps & { evolution: Evolution; patientName?: string }) {
  const refresh = useRefreshChart(clinicId);
  const date = formatCalendarDate(evolution.evolutionDate);

  return (
    <ClinicalRecordCard
      {...props}
      heading={patientName ? `${patientName} — sessão de ${date}` : `Sessão de ${date}`}
      record={evolution}
      sections={[
        { label: 'Subjetivo', text: evolution.subjective, required: true },
        { label: 'Objetivo', text: evolution.objective, required: true },
        { label: 'Avaliação', text: evolution.assessment, required: true },
        { label: 'Plano', text: evolution.plan, required: true },
        { label: 'Observações', text: evolution.notes },
      ]}
      onSign={async () => {
        await evolutionsService.sign(clinicId, evolution.id);
        toast.success('Evolução assinada');
        await refresh();
      }}
      onDiscard={async () => {
        await evolutionsService.discard(clinicId, evolution.id);
        toast.success('Rascunho descartado');
        await refresh();
      }}
      onAddAddendum={async (text) => {
        await evolutionsService.addAddendum(clinicId, evolution.id, text);
        toast.success('Adendo registrado');
        await refresh();
      }}
    />
  );
}

export function AssessmentCard({ assessment, clinicId, ...props }: CommonProps & { assessment: PatientAssessment }) {
  const refresh = useRefreshChart(clinicId);
  const kind = assessment.kind === 'initial' ? 'Avaliação inicial' : 'Reavaliação';

  return (
    <ClinicalRecordCard
      {...props}
      heading={`${kind} — ${formatCalendarDate(assessment.assessmentDate)}`}
      record={assessment}
      sections={ASSESSMENT_SECTIONS.map((section) => ({
        label: section.label,
        text: assessment[section.name],
        required: 'required' in section,
      }))}
      onSign={async () => {
        await clinicalRecordsService.signAssessment(clinicId, assessment.id);
        toast.success('Avaliação assinada');
        await refresh();
      }}
      onDiscard={async () => {
        await clinicalRecordsService.discardAssessment(clinicId, assessment.id);
        toast.success('Rascunho descartado');
        await refresh();
      }}
      onAddAddendum={async (text) => {
        await clinicalRecordsService.addAssessmentAddendum(clinicId, assessment.id, text);
        toast.success('Adendo registrado');
        await refresh();
      }}
    />
  );
}
