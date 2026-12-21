import { Module } from '@nestjs/common';
import { appConfig } from '../../config';
import { SchedulingDriverName } from '../../config/env.validation';
import { NotificationsModule } from '../notifications/notifications.module';
import { AgendaApiAdapter } from './agenda-api.adapter';
import { AgendaReleaseSweeper } from './agenda-release.sweeper';
import { AgendaWebhookController } from './agenda-webhook.controller';
import { LocalSchedulingAdapter } from './local-scheduling.adapter';
import { SCHEDULING_PORT, SchedulingPort } from './scheduling.port';

/** Builds the driver chosen by SCHEDULING_DRIVER (`local` by default). */
export function createSchedulingPort(): SchedulingPort {
  const { scheduling } = appConfig();
  if (scheduling.driver === SchedulingDriverName.AgendaApi) {
    return new AgendaApiAdapter({
      url: scheduling.agendaApiUrl ?? '',
      apiKey: scheduling.agendaApiKey ?? '',
      timeoutMs: scheduling.timeoutMs,
    });
  }
  return new LocalSchedulingAdapter();
}

@Module({
  imports: [NotificationsModule],
  controllers: [AgendaWebhookController],
  providers: [
    { provide: SCHEDULING_PORT, useFactory: createSchedulingPort },
    AgendaReleaseSweeper,
  ],
  exports: [SCHEDULING_PORT],
})
export class SchedulingModule {}
