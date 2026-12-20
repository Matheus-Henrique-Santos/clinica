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

  async create(payload: CreateClinicPayload) {
    const response = await api.post<Clinic>('/clinics', payload);
    return response.data;
  },
};
