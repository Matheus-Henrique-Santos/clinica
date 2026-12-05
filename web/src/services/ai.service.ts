import api from './api';
import type { SoapContent } from './records.service';

export type AssistAction = 'correct' | 'soap' | 'suggest';

export interface AssistResult {
  action: AssistAction;
  fields?: SoapContent;
  suggestions?: string[];
  model: string;
}

export const aiService = {
  async status(clinicId: string) {
    const response = await api.get<{ enabled: boolean }>(`/clinics/${clinicId}/ai/status`);
    return response.data;
  },

  /** A proposal for the SOAP editor; the API never saves it. */
  async assist(clinicId: string, body: { action: AssistAction; patientId: string; fields?: SoapContent; text?: string }) {
    const response = await api.post<AssistResult>(`/clinics/${clinicId}/ai/record-assist`, body);
    return response.data;
  },
};
