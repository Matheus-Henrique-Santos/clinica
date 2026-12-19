import { Process, Processor } from '@nestjs/bull';
import type { Job } from 'bull';
import { appConfig } from '../../../config';
import { NotifyDriverName } from '../../../config/env.validation';
import { EmailService } from '../services/email.service';
import {
  type AppointmentNoticeKind,
  NotificaApiNotifier,
} from '../services/notifica-api.notifier';

interface AppointmentReminderData {
  appointmentId: string;
  patientName: string;
  patientEmail: string;
  appointmentDate: string;
  /** IANA zone of the clinic; jobs queued before it existed fall back to São Paulo. */
  timeZone?: string;
}

const LABELS: Record<AppointmentNoticeKind, string> = {
  reminder: 'Lembrete',
  confirmation: 'Confirmação',
  cancellation: 'Cancelamento',
};

/**
 * Sends the patient e-mails queued by NotificationService, by SMTP here
 * (NOTIFY_DRIVER=local) or through notifica-api. A failure that a retry
 * cannot fix (refused key or data) is discarded instead of retried by Bull.
 */
@Processor('appointments')
export class AppointmentReminderJob {
  constructor(
    private emailService: EmailService,
    private notifica: NotificaApiNotifier,
  ) {}

  @Process('send-reminder')
  sendReminder(job: Job<AppointmentReminderData>) {
    return this.deliver('reminder', job);
  }

  @Process('send-confirmation')
  sendConfirmation(job: Job<AppointmentReminderData>) {
    return this.deliver('confirmation', job);
  }

  @Process('send-cancellation')
  sendCancellation(
    job: Job<
      Omit<AppointmentReminderData, 'appointmentDate'> & {
        appointmentDate?: string;
        sessions?: number;
      }
    >,
  ) {
    return this.deliver('cancellation', job);
  }

  private async deliver(
    kind: AppointmentNoticeKind,
    job: Job<
      Omit<AppointmentReminderData, 'appointmentDate'> & {
        appointmentDate?: string;
        sessions?: number;
      }
    >,
  ) {
    const {
      appointmentId,
      patientName,
      patientEmail,
      appointmentDate,
      timeZone,
      sessions,
    } = job.data;
    console.log(`[Job] ${LABELS[kind]} para ${patientEmail}...`);

    const result =
      appConfig().notifications.driver === NotifyDriverName.NotificaApi
        ? await this.notifica.send(kind, {
            appointmentId,
            to: patientEmail,
            patientName,
            appointmentDate,
            timeZone,
          })
        : await this.sendByEmail(
            kind,
            patientEmail,
            patientName,
            appointmentDate,
            timeZone,
            sessions,
          );

    if (result.sent) {
      console.log(`[Job] ${LABELS[kind]} enviado: ${result.messageId}`);
      return { success: true, messageId: result.messageId };
    }

    if ('retryable' in result && result.retryable === false) {
      await job.discard();
    }
    throw new Error(
      `Falha ao enviar ${LABELS[kind].toLowerCase()}: ${'reason' in result && result.reason ? result.reason : result.error}`,
    );
  }

  private sendByEmail(
    kind: AppointmentNoticeKind,
    to: string,
    patientName: string,
    appointmentDate: string | undefined,
    timeZone: string | undefined,
    sessions: number | undefined,
  ) {
    switch (kind) {
      case 'reminder':
        return this.emailService.sendAppointmentReminder(
          to,
          patientName,
          new Date(appointmentDate as string),
          timeZone,
        );
      case 'confirmation':
        return this.emailService.sendAppointmentConfirmation(
          to,
          patientName,
          new Date(appointmentDate as string),
          timeZone,
        );
      default:
        return this.emailService.sendAppointmentCancellation(
          to,
          patientName,
          appointmentDate ? new Date(appointmentDate) : undefined,
          timeZone,
          sessions,
        );
    }
  }
}
