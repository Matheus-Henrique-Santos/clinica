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
 * A second, slower pass (AGENDA_ORPHAN_SWEEP_INTERVAL_MS) cancels there the
 * bookings no appointment here holds any more.
 */
@Injectable()
export class AgendaReleaseSweeper
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(AgendaReleaseSweeper.name);
  private timer: NodeJS.Timeout | null = null;
  private orphanTimer: NodeJS.Timeout | null = null;
  private running: Promise<number> | null = null;
  private orphansRunning: Promise<number> | null = null;

  constructor(
    @Inject(SCHEDULING_PORT) private readonly scheduling: SchedulingPort,
    private readonly dataSource: DataSource,
  ) {}

  onApplicationBootstrap(): void {
    if (this.scheduling.driver !== SchedulingDriverName.AgendaApi) return;
    const { sweepIntervalMs, orphanSweepIntervalMs } = appConfig().scheduling;
    this.timer = setInterval(() => void this.sweep(), sweepIntervalMs);
    this.timer.unref();
    this.orphanTimer = setInterval(
      () => void this.sweepOrphans(),
      orphanSweepIntervalMs,
    );
    this.orphanTimer.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    if (this.orphanTimer) clearInterval(this.orphanTimer);
    this.timer = null;
    this.orphanTimer = null;
    await this.running?.catch(() => 0);
    await this.orphansRunning?.catch(() => 0);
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

  /** Cancels bookings in the shared agenda that no appointment holds. */
  sweepOrphans(): Promise<number> {
    this.orphansRunning ??= this.scheduling
      .sweepOrphans(this.dataSource.manager)
      .catch((error: unknown) => {
        this.logger.warn(`Agenda orphan sweep failed: ${String(error)}`);
        return 0;
      })
      .finally(() => {
        this.orphansRunning = null;
      });
    return this.orphansRunning;
  }
}
