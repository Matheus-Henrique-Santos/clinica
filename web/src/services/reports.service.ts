import api from './api';
import { AppointmentStatus } from '../types';

export const reportsService = {
  async downloadAppointmentsExcel(clinicId: string, params?: {
    startDate?: string;
    endDate?: string;
    status?: AppointmentStatus;
  }) {
    const response = await api.get(
      `/clinics/${clinicId}/reports/appointments/excel`,
      {
        params,
        responseType: 'blob',
      }
    );
    return response.data;
  },

  async downloadAppointmentsPdf(clinicId: string, params?: {
    startDate?: string;
    endDate?: string;
    status?: AppointmentStatus;
  }) {
    const response = await api.get(
      `/clinics/${clinicId}/reports/appointments/pdf`,
      {
        params,
        responseType: 'blob',
      }
    );
    return response.data;
  },

  async downloadFinancialExcel(clinicId: string, params?: {
    startDate?: string;
    endDate?: string;
  }) {
    const response = await api.get(
      `/clinics/${clinicId}/reports/financial/excel`,
      {
        params,
        responseType: 'blob',
      }
    );
    return response.data;
  },

  async downloadFinancialPdf(clinicId: string, params?: {
    startDate?: string;
    endDate?: string;
  }) {
    const response = await api.get(
      `/clinics/${clinicId}/reports/financial/pdf`,
      {
        params,
        responseType: 'blob',
      }
    );
    return response.data;
  },

  async downloadProfessionalsExcel(clinicId: string, params?: {
    startDate?: string;
    endDate?: string;
  }) {
    const response = await api.get(
      `/clinics/${clinicId}/reports/professionals/excel`,
      {
        params,
        responseType: 'blob',
      }
    );
    return response.data;
  },

  async downloadProfessionalsPdf(clinicId: string, params?: {
    startDate?: string;
    endDate?: string;
  }) {
    const response = await api.get(
      `/clinics/${clinicId}/reports/professionals/pdf`,
      {
        params,
        responseType: 'blob',
      }
    );
    return response.data;
  },
};

export function downloadFile(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}
