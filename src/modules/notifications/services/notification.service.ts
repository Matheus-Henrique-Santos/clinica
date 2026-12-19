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

  /** Queued by the reminder sweep when the appointment is about a day away. */
  async scheduleReminder(data: AppointmentNotificationData) {
    const job = await this.appointmentQueue.add('send-reminder', data, {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
    });

    console.log(`[Reminder] Enfileirado: ${job.id}`);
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
}
