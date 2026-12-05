import api from './api';
import type { AppointmentStatus } from '../types';

export interface DashboardAgendaItem {
  id: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  patientId: string | null;
  patientName: string | null;
  professionalId: string;
  professionalName: string | null;
  seriesId: string | null;
}

export interface DashboardPendingRecord {
  appointmentId: string;
  patientId: string;
  patientName: string | null;
  professionalName: string | null;
  startTime: string;
  hasDraft: boolean;
}

export interface DayDashboard {
  /** Clinic-local day, YYYY-MM-DD. */
  date: string;
  timeZone: string;
  scope: 'clinic' | 'professional';
  holiday: { name: string; closed: boolean } | null;
  totals: {
    scheduled: number;
    pending: number;
    confirmed: number;
    completed: number;
    noShow: number;
    cancelled: number;
  };
  agenda: DashboardAgendaItem[];
  week: Array<{ date: string; count: number }>;
  attendance: { attended: number; missed: number; noShowRate: number | null; windowDays: number };
  pendingRecords: { total: number; windowDays: number; items: DashboardPendingRecord[] } | null;
}

export const dashboardService = {
  /** Summary of one clinic-local day; without `date` the clinic's today. */
  async day(clinicId: string, date?: string): Promise<DayDashboard> {
    const response = await api.get<DayDashboard>(`/clinics/${clinicId}/dashboard`, {
      params: date ? { date } : undefined,
    });
    return response.data;
  },
};
