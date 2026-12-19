import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { EmailService } from './services/email.service';
import { NotificationService } from './services/notification.service';
import { NotificaApiNotifier } from './services/notifica-api.notifier';
import { PatientNotices } from './services/patient-notices.service';
import { AppointmentReminderJob } from './jobs/appointment-reminder.job';
import { ReminderSweeper } from './jobs/reminder.sweeper';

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
    PatientNotices,
    AppointmentReminderJob,
    ReminderSweeper,
  ],
  exports: [EmailService, NotificationService, PatientNotices],
})
export class NotificationsModule {}
