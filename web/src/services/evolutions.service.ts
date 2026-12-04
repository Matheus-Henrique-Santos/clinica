import api from './api';
import type { ClinicalAddendum, Evolution, RecordStatus } from '../types';

export interface EvolutionContent {
  subjective?: string | null;
  objective?: string | null;
  assessment?: string | null;
  plan?: string | null;
  painLevel?: number | null;
  notes?: string | null;
}

export interface EvolutionFilters {
  patientId?: string;
  professionalId?: string;
  appointmentId?: string;
  status?: RecordStatus;
  from?: string;
  to?: string;
}

const base = (clinicId: string) => `/clinics/${clinicId}/evolutions`;

/** SOAP session notes; patient, professional and date come from the appointment. */
export const evolutionsService = {
  async list(clinicId: string, filters?: EvolutionFilters) {
    const response = await api.get<Evolution[]>(base(clinicId), { params: filters });
    return response.data;
  },

  async create(clinicId: string, appointmentId: string, content: EvolutionContent) {
    const response = await api.post<Evolution>(base(clinicId), { appointmentId, ...content });
    return response.data;
  },

  async update(clinicId: string, id: string, content: EvolutionContent) {
    const response = await api.put<Evolution>(`${base(clinicId)}/${id}`, content);
    return response.data;
  },

  async sign(clinicId: string, id: string) {
    const response = await api.post<Evolution>(`${base(clinicId)}/${id}/sign`);
    return response.data;
  },

  async addAddendum(clinicId: string, id: string, text: string) {
    const response = await api.post<ClinicalAddendum>(`${base(clinicId)}/${id}/addenda`, { text });
    return response.data;
  },

  /** Only drafts can be discarded. */
  async discard(clinicId: string, id: string) {
    await api.delete(`${base(clinicId)}/${id}`);
  },
};
