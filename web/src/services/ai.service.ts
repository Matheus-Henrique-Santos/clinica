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
    const response = await api.get<{ enabled: boolean; installed?: boolean; clinicConsent?: boolean }>(`/clinics/${clinicId}/ai/status`);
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

export interface ChatCitation {
  n: number;
  sourceType: 'evolution' | 'assessment' | 'addendum' | 'schedule';
  sourceId: string;
  date: string;
  label: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: ChatCitation[];
  createdAt: string;
}

export const patientChatService = {
  async history(clinicId: string, patientId: string) {
    const response = await api.get<{ notice: string; messages: ChatMessage[] }>(`/clinics/${clinicId}/patients/${patientId}/chat`);
    return response.data;
  },

  async ask(clinicId: string, patientId: string, question: string) {
    // contextNotice: part of a long record was left out of this answer.
    const response = await api.post<{ notice: string; asked: ChatMessage; replied: ChatMessage; contextNotice?: string | null }>(
      `/clinics/${clinicId}/patients/${patientId}/chat`,
      { question },
    );
    return response.data;
  },
};
