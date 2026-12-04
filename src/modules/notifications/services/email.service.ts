import { Injectable } from '@nestjs/common';
import nodemailer from 'nodemailer';

interface EmailPayload {
  to: string;
  subject: string;
  html: string;
}

@Injectable()
export class EmailService {
  private transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT || '587'),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD,
    },
  });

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

  private async send(payload: EmailPayload) {
    try {
      if (!process.env.SMTP_USER || !process.env.SMTP_PASSWORD) {
        console.warn(
          'SMTP não configurado. Email seria enviado para:',
          payload.to,
        );
        return { sent: false, reason: 'SMTP not configured' };
      }

      const result = await this.transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        ...payload,
      });

      return { sent: true, messageId: result.messageId };
    } catch (error) {
      console.error('Erro ao enviar email:', error);
      return {
        sent: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
