import { Injectable, Logger } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import { appConfig } from '../../../config';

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
  ) {
    const formattedDate = appointmentDate.toLocaleDateString('pt-BR', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const html = `
      <h2>Lembrete de Consulta</h2>
      <p>Olá ${patientName},</p>
      <p>Você tem uma consulta marcada para <strong>${formattedDate}</strong>.</p>
      <p>Por favor, chegue 10 minutos mais cedo.</p>
      <hr />
      <p>ZenFisio - Gerenciador de Clínicas</p>
    `;

    return this.send({
      to,
      subject: 'Lembrete de Consulta - ZenFisio',
      html,
    });
  }

  async sendAppointmentConfirmation(
    to: string,
    patientName: string,
    appointmentDate: Date,
  ) {
    const formattedDate = appointmentDate.toLocaleDateString('pt-BR', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const html = `
      <h2>Consulta Confirmada</h2>
      <p>Olá ${patientName},</p>
      <p>Sua consulta foi confirmada para <strong>${formattedDate}</strong>.</p>
      <p>Em caso de dúvidas, entre em contato com a clínica.</p>
      <hr />
      <p>ZenFisio - Gerenciador de Clínicas</p>
    `;

    return this.send({
      to,
      subject: 'Consulta Confirmada - ZenFisio',
      html,
    });
  }

  async sendAppointmentCancellation(to: string, patientName: string) {
    const html = `
      <h2>Consulta Cancelada</h2>
      <p>Olá ${patientName},</p>
      <p>Sua consulta foi cancelada.</p>
      <p>Para agendar um novo horário, entre em contato com a clínica.</p>
      <hr />
      <p>ZenFisio - Gerenciador de Clínicas</p>
    `;

    return this.send({
      to,
      subject: 'Consulta Cancelada - ZenFisio',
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
