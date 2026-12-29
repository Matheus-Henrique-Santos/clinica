import api from './api';
import type { Clinic } from '../types';

export interface CreateClinicPayload {
  name: string;
  description?: string;
  phone?: string;
  email?: string;
  address?: string;
}

/** A null clears the field. */
export type UpdateClinicPayload = Pick<
  Clinic,
  'name' | 'phone' | 'email' | 'address' | 'timeZone' | 'observesOptionalHolidays' | 'aiEnabled'
>;

/** A clinic closed in the last 30 days, for whom it left without one. */
export interface ClosedClinicNotice {
  id: string;
  name: string;
  closedAt: string;
  reopenUntil: string;
  /** Only who opened it. */
  canReopen: boolean;
}

export interface ReopenResult {
  clinic: Clinic;
  /** Team members whose access came back. */
  restored: number;
  /** Who joined another clinic meanwhile and stays there. */
  notRestored: number;
}

export const clinicsService = {
  async list() {
    const response = await api.get<Clinic[]>('/clinics');
    return response.data;
  },

  async getById(id: string) {
    const response = await api.get<Clinic>(`/clinics/${id}`);
    return response.data;
  },

  async update(id: string, payload: UpdateClinicPayload) {
    const response = await api.put<Clinic>(`/clinics/${id}`, payload);
    return response.data;
  },

  /** Confirmed by typing the clinic's name and the owner's password. */
  async close(id: string, payload: { name: string; password: string }) {
    const response = await api.post<Clinic>(`/clinics/${id}/close`, payload);
    return response.data;
  },

  async reopen(id: string) {
    const response = await api.post<ReopenResult>(`/clinics/${id}/reopen`, {});
    return response.data;
  },

  async closed() {
    const response = await api.get<ClosedClinicNotice[]>('/clinics/closed');
    return response.data;
  },

  async create(payload: CreateClinicPayload) {
    const response = await api.post<Clinic>('/clinics', payload);
    return response.data;
  },
};
