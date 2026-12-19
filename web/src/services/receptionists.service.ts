import api from './api';

export interface Receptionist {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface CreateReceptionistPayload {
  firstName: string;
  lastName: string;
  email: string;
}

/** Reception logins; every route here is for the clinic owner only. */
export const receptionistsService = {
  async list(clinicId: string) {
    const response = await api.get<Receptionist[]>(`/clinics/${clinicId}/receptionists`);
    return response.data;
  },

  /** `tempPassword` comes only when the account was created now. */
  async create(clinicId: string, payload: CreateReceptionistPayload) {
    const response = await api.post<Receptionist & { tempPassword?: string }>(
      `/clinics/${clinicId}/receptionists`,
      payload,
    );
    return response.data;
  },

  async resetPassword(clinicId: string, id: string) {
    const response = await api.post<{ tempPassword: string }>(`/clinics/${clinicId}/receptionists/${id}/password`);
    return response.data;
  },

  async remove(clinicId: string, id: string) {
    await api.delete(`/clinics/${clinicId}/receptionists/${id}`);
  },
};
