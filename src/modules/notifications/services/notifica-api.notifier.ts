import { Injectable, Logger } from '@nestjs/common';
import { appConfig } from '../../../config';
import {
  DEFAULT_TIME_ZONE,
  formatLocal,
} from '../../../shared/time/local-format';

export type AppointmentNoticeKind =
  'reminder' | 'confirmation' | 'cancellation';

export interface AppointmentNotice {
  appointmentId: string;
  to: string;
  patientName: string;
  /** ISO instant; absent on cancellations queued before it was sent along. */
  appointmentDate?: string;
  timeZone?: string;
}

export interface NoticeResult {
  sent: boolean;
  messageId?: string;
  error?: string;
  /** false when repeating the same request can never succeed (bad key, refused data). */
  retryable: boolean;
}

/** Template names registered in notifica-api (README, "Notificações pelo notifica-api"). */
export const NOTIFICA_TEMPLATES: Record<AppointmentNoticeKind, string> = {
  reminder: 'controlador_agendas_reminder',
  confirmation: 'controlador_agendas_confirmation',
  cancellation: 'controlador_agendas_cancellation',
};

type Fetch = typeof globalThis.fetch;

/**
 * Sends the patient e-mails through the shared notifica-api service.
 *
 * Contract (notifica-api v1, bearer key "nt_…"): POST /v1/messages
 * {channel: "email", to, template, data, dedupe_key} with the same value in
 * Idempotency-Key → 202 (200 when the key was already used: same message, no
 * second e-mail); errors are application/problem+json with `code` at the top.
 * The dedupe key carries the appointment and its time, so a Bull retry or a
 * second job for the same notice never mails twice, while a rescheduled
 * appointment gets its own reminder.
 */
@Injectable()
export class NotificaApiNotifier {
  private readonly logger = new Logger(NotificaApiNotifier.name);

  /** Swappable in tests; resolved at call time so a spied global fetch is seen too. */
  fetch: Fetch = (input: Parameters<Fetch>[0], init?: RequestInit) =>
    globalThis.fetch(input, init);

  static dedupeKey(
    kind: AppointmentNoticeKind,
    notice: AppointmentNotice,
  ): string {
    return `controlador_agendas:${kind}:${notice.appointmentId}:${notice.appointmentDate ?? 'na'}`.slice(
      0,
      128,
    );
  }

  async send(
    kind: AppointmentNoticeKind,
    notice: AppointmentNotice,
  ): Promise<NoticeResult> {
    const { notificaApiUrl, notificaApiKey, timeoutMs } =
      appConfig().notifications;
    if (!notificaApiUrl || !notificaApiKey) {
      return {
        sent: false,
        error: 'NOTIFICA_API_URL/NOTIFICA_API_KEY ausentes',
        retryable: false,
      };
    }

    const key = NotificaApiNotifier.dedupeKey(kind, notice);
    const data: Record<string, string> = { patient_name: notice.patientName };
    if (notice.appointmentDate) {
      data.appointment_at = formatLocal(
        new Date(notice.appointmentDate),
        notice.timeZone ?? DEFAULT_TIME_ZONE,
        'long',
      );
    }

    let response: Response;
    try {
      response = await this.fetch(
        `${notificaApiUrl.replace(/\/+$/, '')}/v1/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${notificaApiKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'Idempotency-Key': key,
          },
          body: JSON.stringify({
            channel: 'email',
            to: notice.to,
            template: NOTIFICA_TEMPLATES[kind],
            data,
            dedupe_key: key,
          }),
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
    } catch (error) {
      return {
        sent: false,
        error: `notifica-api fora do ar: ${error instanceof Error ? error.message : String(error)}`,
        retryable: true,
      };
    }

    const body = (await response.json().catch(() => null)) as {
      id?: unknown;
      code?: unknown;
      detail?: unknown;
    } | null;
    if (response.ok && typeof body?.id === 'string') {
      return { sent: true, messageId: body.id, retryable: false };
    }

    const code = typeof body?.code === 'string' ? body.code : 'sem código';
    const detail = typeof body?.detail === 'string' ? `: ${body.detail}` : '';
    // 408/429 and 5xx may pass; any other refusal (key, scope, template, data) will not.
    const retryable =
      response.status === 408 ||
      response.status === 429 ||
      response.status >= 500 ||
      response.ok;
    if (!retryable) {
      this.logger.error(
        `notifica-api recusou ${kind} da consulta ${notice.appointmentId}: HTTP ${response.status} ${code}${detail}`,
      );
    }
    return {
      sent: false,
      error: `notifica-api HTTP ${response.status} ${code}${detail}`,
      retryable,
    };
  }
}
