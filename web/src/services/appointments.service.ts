import api from './api';
import type { Appointment } from '../types';
import { AppointmentStatus } from '../types';

interface CreateAppointmentPayload {
  clinicId: string;
  professionalId: string;
  /** `null` clears the field on update. */
  patientId?: string | null;
  roomId?: string;
  appointmentTypeId?: string | null;
  startTime: Date;
  endTime: Date;
  notes?: string | null;
  /** Price in reais. */
  value?: number | null;
}

export interface AvailabilityParams {
  professionalId: string;
  /** First local day searched (YYYY-MM-DD); defaults to today. */
  from?: string;
  days?: number;
  durationMinutes?: number;
  appointmentTypeId?: string;
  stepMinutes?: number;
  limit?: number;
}

export interface AvailableSlot {
  start: string;
  end: string;
  date: string;
  time: string;
  /** Places still open at this time (capacity − already booked). */
  remaining: number;
}

export interface Availability {
  professionalId: string;
  timeZone: string;
  from: string;
  to: string;
  durationMinutes: number;
  capacity: number;
  scheduleConfigured: boolean;
  slots: AvailableSlot[];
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

  /** Takes back a done or no-show marked by mistake: the session is confirmed again. */
  async undoOutcome(clinicId: string, appointmentId: string) {
    const response = await api.post<Appointment>(`/clinics/${clinicId}/appointments/${appointmentId}/undo-outcome`);
    return response.data;
  },

  /** PDF receipt of a finished session, with the file name the API gives it. */
  async receipt(clinicId: string, appointmentId: string): Promise<{ blob: Blob; filename: string }> {
    const response = await api.get<Blob>(`/clinics/${clinicId}/appointments/${appointmentId}/receipt`, { responseType: 'blob' });
    const disposition = String(response.headers['content-disposition'] ?? '');
    return { blob: response.data, filename: /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'recibo.pdf' };
  },

  async delete(clinicId: string, appointmentId: string) {
    await api.delete(`/clinics/${clinicId}/appointments/${appointmentId}`);
  },

  /** Next free slots: skips holidays, closures, time off and full times. */
  async availability(clinicId: string, params: AvailabilityParams) {
    const response = await api.get<Availability>(`/clinics/${clinicId}/availability`, { params });
    return response.data;
  },
};
