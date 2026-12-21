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

/** Why a download failed: the API answers JSON, which arrives as a Blob like the file would. */
export async function downloadErrorMessage(error: unknown, fallback: string): Promise<string> {
  const response = (error as { response?: { status?: number; data?: unknown } })?.response;
  // An unexpected failure only says "Internal server error".
  if (response?.status === 500) return fallback;
  const data = response?.data;
  let body: unknown = data;
  if (data instanceof Blob) {
    try {
      body = JSON.parse(await data.text());
    } catch {
      body = undefined;
    }
  }
  const message = (body as { message?: unknown } | undefined)?.message;
  if (Array.isArray(message)) return message.join('. ');
  if (typeof message === 'string' && message !== '') return message;
  return fallback;
}
