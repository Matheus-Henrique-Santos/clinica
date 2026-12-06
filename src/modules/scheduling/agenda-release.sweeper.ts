import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { appConfig } from '../../config';
import { SchedulingDriverName } from '../../config/env.validation';
import { SCHEDULING_PORT, type SchedulingPort } from './scheduling.port';

/**
 * With the shared agenda service, cancellations are released there after the
 * local commit. If that call fails (service down, timeout), the appointment
 * keeps its booking id; this sweep retries every AGENDA_SWEEP_INTERVAL_MS
 * until the service confirms. Runs only with SCHEDULING_DRIVER=agenda-api;
 * several API instances sweeping at once is harmless (cancel is idempotent).
 */
@Injectable()
export class AgendaReleaseSweeper
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(AgendaReleaseSweeper.name);
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<number> | null = null;

  constructor(
    @Inject(SCHEDULING_PORT) private readonly scheduling: SchedulingPort,
    private readonly dataSource: DataSource,
  ) {}

  onApplicationBootstrap(): void {
    if (this.scheduling.driver !== SchedulingDriverName.AgendaApi) return;
    const every = appConfig().scheduling.sweepIntervalMs;
    this.timer = setInterval(() => void this.sweep(), every);
    this.timer.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.running?.catch(() => 0);
  }

  /** One pass; a pass already running is joined instead of doubled. */
  sweep(): Promise<number> {
    this.running ??= this.scheduling
      .sweepReleases(this.dataSource.manager)
      .then((released) => {
        if (released > 0) {
          this.logger.log(`Released ${released} cancelled booking(s)`);
        }
        return released;
      })
      .catch((error: unknown) => {
        this.logger.warn(`Agenda release sweep failed: ${String(error)}`);
        return 0;
      })
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }
}
