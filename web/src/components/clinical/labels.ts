import type { AccessLogEntry } from '../../types';

/** Assessment sections in reading order; `required` ones gate signing. */
export const ASSESSMENT_SECTIONS = [
  { name: 'chiefComplaint', label: 'Queixa principal', required: true },
  { name: 'historyOfPresentIllness', label: 'História da doença atual' },
  { name: 'pastHistory', label: 'Antecedentes e cirurgias' },
  { name: 'medications', label: 'Medicamentos em uso' },
  { name: 'physicalExam', label: 'Exame físico', required: true },
  { name: 'functionalDiagnosis', label: 'Diagnóstico cinético-funcional', required: true },
  { name: 'goals', label: 'Objetivos', required: true },
  { name: 'treatmentPlan', label: 'Plano de tratamento', required: true },
] as const;


const ACTIONS: Record<AccessLogEntry['action'], string> = {
  list: 'listou',
  view: 'abriu',
  create: 'criou',
  update: 'editou',
  sign: 'assinou',
  addendum: 'registrou adendo em',
  discard: 'descartou',
};

const RECORDS: Record<AccessLogEntry['recordType'], string> = {
  evolution: 'evolução',
  assessment: 'avaliação',
  patient_record: 'o prontuário',
};

/** Sentence fragment for one trail entry, e.g. "abriu o prontuário". */
export function describeAccess(entry: AccessLogEntry): string {
  const record = RECORDS[entry.recordType];
  if (entry.recordType === 'patient_record') return `${ACTIONS[entry.action]} ${record}`;
  return entry.action === 'list' ? `listou ${record === 'evolução' ? 'evoluções' : 'avaliações'}` : `${ACTIONS[entry.action]} ${record}`;
}

