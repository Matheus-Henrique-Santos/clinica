import api from './api';
import type { Patient } from '../types';

export interface CreatePatientPayload {
  userId?: string;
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
  async list(clinicId: string) {
    const response = await api.get<Patient[]>(`/clinics/${clinicId}/patients`);
    return response.data;
  },

  async search(clinicId: string, query: string) {
    const response = await api.get<Patient[]>(
      `/clinics/${clinicId}/patients/search`,
      { params: { q: query } }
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
    const response = await api.post<Patient & { tempPassword?: string }>(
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

  async delete(clinicId: string, patientId: string) {
    await api.delete(`/clinics/${clinicId}/patients/${patientId}`);
  },
};
