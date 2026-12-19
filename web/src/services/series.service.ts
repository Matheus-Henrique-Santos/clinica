import api from './api';
import type { Appointment } from '../types';

export interface SeriesRule {
  professionalId: string;
  patientId?: string;
  appointmentTypeId?: string;
  durationMinutes?: number;
  /** First day considered, YYYY-MM-DD. */
  startDate: string;
  /** Local start time, HH:MM. */
  startTime: string;
  /** 0 = Sunday … 6 = Saturday. */
  weekdays: number[];
  sessions: number;
}

export interface SeriesOccurrence {
  date: string;
  start: string;
  end: string;
  status: 'scheduled' | 'skipped';
  reason?: string;
}

export interface SeriesPreview {
  durationMinutes: number;
  scheduled: number;
  complete: boolean;
  until: string;
  occurrences: SeriesOccurrence[];
}

export const seriesService = {
  async preview(clinicId: string, rule: SeriesRule) {
    const response = await api.post<SeriesPreview>(`/clinics/${clinicId}/appointment-series/preview`, rule);
    return response.data;
  },

  async create(clinicId: string, rule: SeriesRule & { notes?: string; value?: number; expectedStarts: string[] }) {
    const response = await api.post<{ appointments: Appointment[]; complete: boolean }>(
      `/clinics/${clinicId}/appointment-series`,
      rule,
    );
    return response.data;
  },

  /** Cancels the session and every later open one of the package. */
  async cancelFollowing(clinicId: string, seriesId: string, fromAppointmentId: string) {
    const response = await api.post<{ cancelled: number }>(`/clinics/${clinicId}/appointment-series/${seriesId}/cancel`, {
      fromAppointmentId,
    });
    return response.data;
  },

  /** Moves the session and every later open one to a new local time. */
  async rescheduleFollowing(clinicId: string, seriesId: string, fromAppointmentId: string, startTime: string) {
    const response = await api.post<{ moved: number }>(`/clinics/${clinicId}/appointment-series/${seriesId}/reschedule`, {
      fromAppointmentId,
      startTime,
    });
    return response.data;
  },
};
