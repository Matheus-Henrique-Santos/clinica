import { Process, Processor } from '@nestjs/bull';
import type { Job } from 'bull';
import { EmailService } from '../services/email.service';

interface AppointmentReminderData {
  appointmentId: string;
  patientName: string;
  patientEmail: string;
  appointmentDate: string;
  /** IANA zone of the clinic; jobs queued before it existed fall back to São Paulo. */
  timeZone?: string;
}

@Processor('appointments')
export class AppointmentReminderJob {
  constructor(private emailService: EmailService) {}

  @Process('send-reminder')
  async sendReminder(job: Job<AppointmentReminderData>) {
    const { patientName, patientEmail, appointmentDate, timeZone } = job.data;

    console.log(`[Job] Enviando lembrete para ${patientEmail}...`);

    const result = await this.emailService.sendAppointmentReminder(
      patientEmail,
      patientName,
      new Date(appointmentDate),
      timeZone,
    );

    if (result.sent) {
      console.log(`[Job] Lembrete enviado com sucesso: ${result.messageId}`);
      return { success: true, messageId: result.messageId };
    } else {
      throw new Error(
        `Falha ao enviar email: ${result.reason || result.error}`,
      );
    }
  }

  @Process('send-confirmation')
  async sendConfirmation(job: Job<AppointmentReminderData>) {
    const { patientName, patientEmail, appointmentDate, timeZone } = job.data;

    console.log(`[Job] Enviando confirmação para ${patientEmail}...`);

    const result = await this.emailService.sendAppointmentConfirmation(
      patientEmail,
      patientName,
      new Date(appointmentDate),
      timeZone,
    );

    if (result.sent) {
      console.log(`[Job] Confirmação enviada com sucesso: ${result.messageId}`);
      return { success: true, messageId: result.messageId };
    } else {
      throw new Error(
        `Falha ao enviar email: ${result.reason || result.error}`,
      );
    }
  }

  @Process('send-cancellation')
  async sendCancellation(
    job: Job<Omit<AppointmentReminderData, 'appointmentDate'>>,
  ) {
    const { patientName, patientEmail } = job.data;

    console.log(`[Job] Enviando cancelamento para ${patientEmail}...`);

    const result = await this.emailService.sendAppointmentCancellation(
      patientEmail,
      patientName,
    );

    if (result.sent) {
      console.log(
        `[Job] Cancelamento enviado com sucesso: ${result.messageId}`,
      );
      return { success: true, messageId: result.messageId };
    } else {
      throw new Error(
        `Falha ao enviar email: ${result.reason || result.error}`,
      );
    }
  }
}
