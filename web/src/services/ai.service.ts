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

export interface EvidenceArticle {
  pmid: string;
  title: string;
  abstract: string;
  journal: string;
  year: string;
  authors: string[];
  url: string;
}

export interface EvidenceResult {
  query: string;
  articles: EvidenceArticle[];
  summary: string;
  points: Array<{ text: string; pmids: string[] }>;
}

export const evidenceService = {
  /** PubMed search; the summary only cites articles in `articles`. */
  async find(clinicId: string, body: { patientId: string; question?: string; fields?: SoapContent }) {
    const response = await api.post<EvidenceResult>(`/clinics/${clinicId}/ai/evidence`, body);
    return response.data;
  },
};
