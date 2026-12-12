import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { EmailService } from './services/email.service';
import { NotificationService } from './services/notification.service';
import { NotificaApiNotifier } from './services/notifica-api.notifier';
import { AppointmentReminderJob } from './jobs/appointment-reminder.job';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'appointments',
    }),
  ],
  providers: [
    EmailService,
    NotificaApiNotifier,
    NotificationService,
    AppointmentReminderJob,
  ],
  exports: [EmailService, NotificationService],
})
export class NotificationsModule {}
