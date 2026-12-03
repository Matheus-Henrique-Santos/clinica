import api from './api';
import type { Evolution } from '../types';

interface CreateEvolutionPayload {
  appointmentId: string;
  patientId: string;
  professionalId: string;
  evolutionDate: Date;
  findings?: string;
  diagnosis?: string;
  treatment?: string;
  notes?: string;
}

export const evolutionsService = {
  async list(clinicId: string) {
    const response = await api.get<Evolution[]>(`/clinics/${clinicId}/evolutions`);
    return response.data;
  },

  async getByPatient(clinicId: string, patientId: string) {
    const response = await api.get<Evolution[]>(
      `/clinics/${clinicId}/evolutions/patient/${patientId}`
    );
    return response.data;
  },

  async getByAppointment(clinicId: string, appointmentId: string) {
    const response = await api.get<Evolution>(
      `/clinics/${clinicId}/evolutions/appointment/${appointmentId}`
    );
    return response.data;
  },

  async getById(clinicId: string, evolutionId: string) {
    const response = await api.get<Evolution>(
      `/clinics/${clinicId}/evolutions/${evolutionId}`
    );
    return response.data;
  },

  async create(clinicId: string, payload: CreateEvolutionPayload) {
    const response = await api.post<Evolution>(
      `/clinics/${clinicId}/evolutions`,
      {
        ...payload,
        evolutionDate: new Date(payload.evolutionDate).toISOString(),
      }
    );
    return response.data;
  },

  async update(clinicId: string, evolutionId: string, payload: Partial<CreateEvolutionPayload>) {
    const response = await api.put<Evolution>(
      `/clinics/${clinicId}/evolutions/${evolutionId}`,
      payload
    );
    return response.data;
  },

  async delete(clinicId: string, evolutionId: string) {
    await api.delete(`/clinics/${clinicId}/evolutions/${evolutionId}`);
  },
};
