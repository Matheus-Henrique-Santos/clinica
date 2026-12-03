import api from './api';
import type { Clinic } from '../types';

export interface CreateClinicPayload {
  name: string;
  description?: string;
  phone?: string;
  email?: string;
  address?: string;
}

export const clinicsService = {
  async list() {
    const response = await api.get<Clinic[]>('/clinics');
    return response.data;
  },

  async create(payload: CreateClinicPayload) {
    const response = await api.post<Clinic>('/clinics', payload);
    return response.data;
  },
};
