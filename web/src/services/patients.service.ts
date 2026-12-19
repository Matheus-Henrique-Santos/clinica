import api from './api';
import type { Patient } from '../types';
import { toPage, type Page } from './pagination';

export interface CreatePatientPayload {
  firstName: string;
  lastName?: string;
  cpf?: string;
  rg?: string;
  dateOfBirth?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  healthInsurance?: string;
  healthInsuranceNumber?: string;
  emergencyContact?: string;
  emergencyPhone?: string;
  diagnosis?: string;
}

export const patientsService = {
  /** One page of active (or removed) patients in name order, with the total of that list. */
  async page(clinicId: string, offset = 0, limit = 50, removed = false): Promise<Page<Patient>> {
    const response = await api.get<Patient[]>(`/clinics/${clinicId}/patients`, {
      params: { offset, limit, removed: removed || undefined },
    });
    return toPage(response);
  },

  async search(clinicId: string, query: string, removed = false) {
    const response = await api.get<Patient[]>(
      `/clinics/${clinicId}/patients/search`,
      { params: { q: query, removed: removed || undefined } }
    );
    return response.data;
  },

  async getById(clinicId: string, patientId: string) {
    const response = await api.get<Patient>(
      `/clinics/${clinicId}/patients/${patientId}`
    );
    return response.data;
  },

  async create(clinicId: string, payload: CreatePatientPayload) {
    const response = await api.post<Patient>(
      `/clinics/${clinicId}/patients`,
      payload
    );
    return response.data;
  },

  /** `null` clears an optional field. */
  async update(
    clinicId: string,
    patientId: string,
    payload: { [K in keyof CreatePatientPayload]?: CreatePatientPayload[K] | null },
  ) {
    const response = await api.put<Patient>(
      `/clinics/${clinicId}/patients/${patientId}`,
      payload
    );
    return response.data;
  },

  /** Back to the lists, with the same record. */
  async restore(clinicId: string, patientId: string) {
    const response = await api.post<Patient>(`/clinics/${clinicId}/patients/${patientId}/restore`);
    return response.data;
  },

  async delete(clinicId: string, patientId: string) {
    await api.delete(`/clinics/${clinicId}/patients/${patientId}`);
  },
};
