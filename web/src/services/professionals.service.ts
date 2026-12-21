import api from './api';
import type { Professional } from '../types';
import { fetchAllPages, toPage } from './pagination';

export interface WorkScheduleEntry {
  start: string;
  end: string;
}

export interface CreateProfessionalPayload {
  userId?: string;
  firstName: string;
  lastName: string;
  email?: string;
  specialty: string;
  licenseNumber?: string;
  phone?: string;
  crp?: string;
  workDays?: string[];
  workStartTime?: string;
  workEndTime?: string;
  workSchedule?: Record<string, WorkScheduleEntry> | null;
}

export const professionalsService = {
  /** Every active professional, fetched page by page. */
  async list(clinicId: string) {
    return fetchAllPages(async (offset, limit) =>
      toPage(
        await api.get<Professional[]>(`/clinics/${clinicId}/professionals`, {
          params: { offset, limit },
        }),
      ),
    );
  },

  async getById(clinicId: string, professionalId: string) {
    const response = await api.get<Professional>(
      `/clinics/${clinicId}/professionals/${professionalId}`
    );
    return response.data;
  },

  async create(clinicId: string, payload: CreateProfessionalPayload) {
    const response = await api.post<Professional & { tempPassword?: string }>(
      `/clinics/${clinicId}/professionals`,
      payload
    );
    return response.data;
  },

  async update(clinicId: string, professionalId: string, payload: Partial<CreateProfessionalPayload>) {
    const response = await api.put<Professional>(
      `/clinics/${clinicId}/professionals/${professionalId}`,
      payload
    );
    return response.data;
  },

  async resetPassword(clinicId: string, professionalId: string) {
    const response = await api.post<{ email: string; tempPassword: string }>(
      `/clinics/${clinicId}/professionals/${professionalId}/password`
    );
    return response.data;
  },

  async delete(clinicId: string, professionalId: string) {
    await api.delete(`/clinics/${clinicId}/professionals/${professionalId}`);
  },
};
