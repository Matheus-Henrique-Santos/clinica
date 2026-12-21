import { Injectable, Logger } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import { appConfig } from '../../../config';
import {
  DEFAULT_TIME_ZONE,
  formatLocal,
} from '../../../shared/time/local-format';

interface EmailPayload {
  to: string;
  subject: string;
  html: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly mail = appConfig().mail;
  private readonly transporter: Transporter<SMTPTransport.SentMessageInfo> | null =
    this.mail.host
      ? nodemailer.createTransport({
          host: this.mail.host,
          port: this.mail.port,
          secure: this.mail.secure,
          auth: this.mail.user
            ? { user: this.mail.user, pass: this.mail.password }
            : undefined,
        })
      : null;

  async sendAppointmentReminder(
    to: string,
    patientName: string,
    appointmentDate: Date,
    timeZone: string = DEFAULT_TIME_ZONE,
  ) {
    const formattedDate = formatLocal(appointmentDate, timeZone, 'long');

    const html = `
      <h2>Lembrete de Consulta</h2>
      <p>Olá ${escapeHtml(patientName)},</p>
      <p>Você tem uma consulta marcada para <strong>${formattedDate}</strong>.</p>
      <p>Por favor, chegue 10 minutos mais cedo.</p>
      <hr />
      <p>controlador_agendas - Gerenciador de Clínicas</p>
    `;

    return this.send({
      to,
      subject: 'Lembrete de Consulta - controlador_agendas',
      html,
    });
  }

  async sendAppointmentConfirmation(
    to: string,
    patientName: string,
    appointmentDate: Date,
    timeZone: string = DEFAULT_TIME_ZONE,
  ) {
    const formattedDate = formatLocal(appointmentDate, timeZone, 'long');

    const html = `
      <h2>Consulta Confirmada</h2>
      <p>Olá ${escapeHtml(patientName)},</p>
      <p>Sua consulta foi confirmada para <strong>${formattedDate}</strong>.</p>
      <p>Em caso de dúvidas, entre em contato com a clínica.</p>
      <hr />
      <p>controlador_agendas - Gerenciador de Clínicas</p>
    `;

    return this.send({
      to,
      subject: 'Consulta Confirmada - controlador_agendas',
      html,
    });
  }

  /** The date is missing only in jobs queued by older versions. */
  async sendAppointmentCancellation(
    to: string,
    patientName: string,
    appointmentDate?: Date,
    timeZone: string = DEFAULT_TIME_ZONE,
    sessions = 1,
  ) {
    const when = appointmentDate
      ? `<strong>${formatLocal(appointmentDate, timeZone, 'long')}</strong>`
      : null;
    const what =
      sessions > 1
        ? `Suas ${sessions} consultas${when ? ` a partir de ${when}` : ''} foram canceladas.`
        : `Sua consulta${when ? ` de ${when}` : ''} foi cancelada.`;

    const html = `
      <h2>Consulta Cancelada</h2>
      <p>Olá ${escapeHtml(patientName)},</p>
      <p>${what}</p>
      <p>Para agendar um novo horário, entre em contato com a clínica.</p>
      <hr />
      <p>controlador_agendas - Gerenciador de Clínicas</p>
    `;

    return this.send({
      to,
      subject: 'Consulta Cancelada - controlador_agendas',
      html,
    });
  }

  private async send(payload: EmailPayload): Promise<{
    sent: boolean;
    messageId?: string;
    reason?: string;
    error?: string;
  }> {
    try {
      if (!this.transporter) {
        this.logger.warn('MAIL_HOST não configurado; e-mail não enviado.');
        return { sent: false, reason: 'SMTP not configured' };
      }

      const result = await this.transporter.sendMail({
        from: this.mail.from,
        ...payload,
      });

      return { sent: true, messageId: result.messageId };
    } catch (error) {
      this.logger.error('Erro ao enviar e-mail', error as Error);
      return {
        sent: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}

/** The name is typed by people; in the HTML it can only be text. */
const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
