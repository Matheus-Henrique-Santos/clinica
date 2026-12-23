import api from './api';
import type { Addendum, Assessment, AssessmentKind, Evolution, RecordType, UserRole } from '../types';

export const SOAP_FIELDS = [
  { key: 'subjective', letter: 'S', label: 'Subjetivo', hint: 'Queixa, dor (EVA), relato do paciente desde a última sessão' },
  { key: 'objective', letter: 'O', label: 'Objetivo', hint: 'Achados do exame: ADM, força, testes, sinais vitais' },
  { key: 'assessment', letter: 'A', label: 'Avaliação', hint: 'Interpretação: evolução em relação aos objetivos' },
  { key: 'plan', letter: 'P', label: 'Plano', hint: 'Conduta realizada e próximos passos' },
] as const;

export const ASSESSMENT_FIELDS = [
  { key: 'chiefComplaint', label: 'Queixa principal' },
  { key: 'historyOfPresentIllness', label: 'História da doença atual' },
  { key: 'pastHistory', label: 'Antecedentes' },
  { key: 'medications', label: 'Medicamentos em uso' },
  { key: 'allergies', label: 'Alergias' },
  { key: 'physicalExam', label: 'Exame físico' },
  { key: 'functionalTests', label: 'Testes funcionais e escalas' },
  { key: 'physioDiagnosis', label: 'Diagnóstico fisioterapêutico' },
  { key: 'goals', label: 'Objetivos do tratamento' },
] as const;

export type SoapKey = (typeof SOAP_FIELDS)[number]['key'];
export type AssessmentKey = (typeof ASSESSMENT_FIELDS)[number]['key'];
export type SoapContent = Partial<Record<SoapKey, string>>;
export type AssessmentContent = Partial<Record<AssessmentKey, string>> & {
  kind?: AssessmentKind;
  assessmentDate?: string;
};

export interface PatientRecord {
  patient: {
    id: string;
    firstName: string;
    lastName?: string;
    dateOfBirth?: string;
    diagnosis?: string;
    healthInsurance?: string;
    /** Asked for no AI in their care. */
    aiOptOut?: boolean;
  };
  evolutions: Evolution[];
  assessments: Assessment[];
}

export interface AccessLogEntry {
  id: string;
  action: 'view' | 'create' | 'update' | 'sign' | 'addendum' | 'delete';
  recordType: RecordType | null;
  recordId: string | null;
  userName: string | null;
  userRole: UserRole | null;
  createdAt: string;
}

const path = (type: RecordType) => (type === 'evolution' ? 'evolutions' : 'assessments');

export const recordsService = {
  async timeline(clinicId: string, patientId: string) {
    const response = await api.get<PatientRecord>(`/clinics/${clinicId}/patients/${patientId}/record`);
    return response.data;
  },

  async accessLog(clinicId: string, patientId: string) {
    const response = await api.get<AccessLogEntry[]>(`/clinics/${clinicId}/patients/${patientId}/record/access-log`);
    return response.data;
  },

  async createEvolution(clinicId: string, appointmentId: string, content: SoapContent) {
    const response = await api.post<Evolution>(`/clinics/${clinicId}/evolutions`, { appointmentId, ...content });
    return response.data;
  },

  async createAssessment(clinicId: string, patientId: string, content: AssessmentContent) {
    const response = await api.post<Assessment>(`/clinics/${clinicId}/assessments`, { patientId, ...content });
    return response.data;
  },

  async update(clinicId: string, type: RecordType, id: string, content: SoapContent | AssessmentContent) {
    const response = await api.put(`/clinics/${clinicId}/${path(type)}/${id}`, content);
    return response.data;
  },

  async sign(clinicId: string, type: RecordType, id: string) {
    const response = await api.post(`/clinics/${clinicId}/${path(type)}/${id}/sign`);
    return response.data;
  },

  async discard(clinicId: string, type: RecordType, id: string) {
    await api.delete(`/clinics/${clinicId}/${path(type)}/${id}`);
  },

  async addAddendum(clinicId: string, type: RecordType, id: string, text: string) {
    const response = await api.post<Addendum>(`/clinics/${clinicId}/${path(type)}/${id}/addenda`, { text });
    return response.data;
  },
};
