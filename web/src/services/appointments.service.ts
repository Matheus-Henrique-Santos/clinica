import api from './api';
import type { Appointment } from '../types';
import { AppointmentStatus } from '../types';

interface CreateAppointmentPayload {
  clinicId: string;
  professionalId: string;
  patientId?: string;
  roomId?: string;
  startTime: Date;
  endTime: Date;
  notes?: string;
}

interface GetAvailableSlotsParams {
  date: string;
  duration: number;
}

interface UpdateStatusPayload {
  status: AppointmentStatus;
}

export const appointmentsService = {
  async list(clinicId: string, params?: {
    startDate?: string;
    endDate?: string;
    status?: AppointmentStatus;
    professionalId?: string;
    patientId?: string;
  }) {
    const response = await api.get<Appointment[]>(
      `/clinics/${clinicId}/appointments`,
      { params }
    );
    return response.data;
  },

  async getById(clinicId: string, appointmentId: string) {
    const response = await api.get<Appointment>(
      `/clinics/${clinicId}/appointments/${appointmentId}`
    );
    return response.data;
  },

  async create(payload: CreateAppointmentPayload) {
    const { clinicId, ...body } = payload;
    const response = await api.post<Appointment>(
      `/clinics/${clinicId}/appointments`,
      {
        ...body,
        startTime: new Date(payload.startTime).toISOString(),
        endTime: new Date(payload.endTime).toISOString(),
      }
    );
    return response.data;
  },

  async update(clinicId: string, appointmentId: string, payload: Partial<CreateAppointmentPayload>) {
    const response = await api.put<Appointment>(
      `/clinics/${clinicId}/appointments/${appointmentId}`,
      payload
    );
    return response.data;
  },

  async changeStatus(clinicId: string, appointmentId: string, payload: UpdateStatusPayload) {
    const response = await api.put<Appointment>(
      `/clinics/${clinicId}/appointments/${appointmentId}/status`,
      payload
    );
    return response.data;
  },

  async delete(clinicId: string, appointmentId: string) {
    await api.delete(`/clinics/${clinicId}/appointments/${appointmentId}`);
  },

  async getAvailableSlots(clinicId: string, professionalId: string, params: GetAvailableSlotsParams) {
    const response = await api.get<any[]>(
      `/clinics/${clinicId}/appointments/available-slots/${professionalId}`,
      { params }
    );
    return response.data;
  },
};
