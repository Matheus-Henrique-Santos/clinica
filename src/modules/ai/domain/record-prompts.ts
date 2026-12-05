import { AssistAction } from '../dto/record-assist.dto';

export const SOAP_KEYS = [
  'subjective',
  'objective',
  'assessment',
  'plan',
] as const;
export type SoapKey = (typeof SOAP_KEYS)[number];
export type SoapFields = Partial<Record<SoapKey, string>>;

const COMMON = `Você auxilia fisioterapeutas brasileiros a redigir o prontuário.
Regras:
- Escreva em português do Brasil, em linguagem técnica de fisioterapia.
- Não invente achados, medidas, diagnósticos nem condutas que não estejam no texto.
- "[PACIENTE]", "[CPF]", "[TELEFONE]" e similares são dados ocultados: mantenha-os como estão.
- Responda apenas com um objeto JSON válido, sem texto antes ou depois.`;

export const PROMPTS: Record<AssistAction, { task: string; system: string }> = {
  [AssistAction.CORRECT]: {
    task: 'record.correct',
    system: `${COMMON}
Tarefa: corrija ortografia, gramática e pontuação de cada campo SOAP, mantendo o sentido, os termos técnicos e as abreviações usuais (ADM, EVA, MMII).
Formato: {"fields": {"subjective": "...", "objective": "...", "assessment": "...", "plan": "..."}} apenas com os campos recebidos.`,
  },
  [AssistAction.SOAP]: {
    task: 'record.soap',
    system: `${COMMON}
Tarefa: organize o texto livre da sessão nos campos SOAP: S (relato do paciente), O (achados do exame), A (análise/evolução) e P (conduta e plano). Deixe vazio o campo sem informação.
Formato: {"fields": {"subjective": "...", "objective": "...", "assessment": "...", "plan": "..."}}`,
  },
  [AssistAction.SUGGEST]: {
    task: 'record.suggest',
    system: `${COMMON}
Tarefa: aponte de 1 a 5 pontos que deixariam a evolução mais completa ou objetiva (ex.: escala de dor ausente, conduta sem parâmetros). Não reescreva o texto.
Formato: {"suggestions": ["...", "..."]}`,
  },
};
