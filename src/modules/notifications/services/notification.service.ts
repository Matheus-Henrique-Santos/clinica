import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import type { Queue } from 'bull';

interface AppointmentNotificationData {
  appointmentId: string;
  patientName: string;
  patientEmail: string;
  appointmentDate: string;
  timeZone?: string;
}

@Injectable()
export class NotificationService {
  constructor(
    @InjectQueue('appointments')
    private appointmentQueue: Queue,
  ) {}

  async scheduleReminder(data: AppointmentNotificationData, delayMs?: number) {
    const delay =
      delayMs || this.calculateReminderDelay(new Date(data.appointmentDate));

    const job = await this.appointmentQueue.add('send-reminder', data, {
      delay,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
    });

    console.log(
      `[Reminder] Agendado para ${new Date(Date.now() + delay).toISOString()}: ${job.id}`,
    );
    return job;
  }

  async scheduleConfirmation(data: AppointmentNotificationData) {
    const job = await this.appointmentQueue.add('send-confirmation', data, {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
    });

    console.log(`[Confirmation] Enfileirado imediatamente: ${job.id}`);
    return job;
  }

  async scheduleCancellation(
    appointmentId: string,
    patientName: string,
    patientEmail: string,
  ) {
    const job = await this.appointmentQueue.add(
      'send-cancellation',
      { appointmentId, patientName, patientEmail },
      {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
      },
    );

    console.log(`[Cancellation] Enfileirado imediatamente: ${job.id}`);
    return job;
  }

  private calculateReminderDelay(appointmentDate: Date): number {
    const now = Date.now();
    const appointmentTime = appointmentDate.getTime();
    const oneHourBefore = appointmentTime - 60 * 60 * 1000;

    if (oneHourBefore < now) {
      return 0;
    }

    return oneHourBefore - now;
  }
}
