import api from './api';
import type {
  AccessLogEntry,
  AssessmentKind,
  ClinicalAddendum,
  PatientAssessment,
  PatientChart,
} from '../types';

export interface AssessmentContent {
  chiefComplaint?: string | null;
  historyOfPresentIllness?: string | null;
  pastHistory?: string | null;
  medications?: string | null;
  physicalExam?: string | null;
  functionalDiagnosis?: string | null;
  goals?: string | null;
  treatmentPlan?: string | null;
  painLevel?: number | null;
}

export interface NewAssessment extends AssessmentContent {
  kind: AssessmentKind;
  appointmentId?: string;
  assessmentDate?: string;
}

const clinicBase = (clinicId: string) => `/clinics/${clinicId}`;

/** Patient chart, assessments (anamnesis) and the LGPD access trail. */
export const clinicalRecordsService = {
  async chart(clinicId: string, patientId: string) {
    const response = await api.get<PatientChart>(`${clinicBase(clinicId)}/patients/${patientId}/record`);
    return response.data;
  },

  async accessLog(clinicId: string, patientId: string) {
    const response = await api.get<AccessLogEntry[]>(
      `${clinicBase(clinicId)}/patients/${patientId}/record/access-log`,
    );
    return response.data;
  },

  async createAssessment(clinicId: string, patientId: string, payload: NewAssessment) {
    const response = await api.post<PatientAssessment>(
      `${clinicBase(clinicId)}/patients/${patientId}/assessments`,
      payload,
    );
    return response.data;
  },

  async updateAssessment(clinicId: string, id: string, content: AssessmentContent & { kind?: AssessmentKind }) {
    const response = await api.put<PatientAssessment>(`${clinicBase(clinicId)}/assessments/${id}`, content);
    return response.data;
  },

  async signAssessment(clinicId: string, id: string) {
    const response = await api.post<PatientAssessment>(`${clinicBase(clinicId)}/assessments/${id}/sign`);
    return response.data;
  },

  async addAssessmentAddendum(clinicId: string, id: string, text: string) {
    const response = await api.post<ClinicalAddendum>(`${clinicBase(clinicId)}/assessments/${id}/addenda`, { text });
    return response.data;
  },

  async discardAssessment(clinicId: string, id: string) {
    await api.delete(`${clinicBase(clinicId)}/assessments/${id}`);
  },
};
