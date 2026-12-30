import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { REOPEN_DAYS } from './clinics.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;
/** Rows per statement: short locks, however many clinics expired at once. */
const BATCH = 500;

/**
 * Who was in a closed clinic (and as what) is kept only to give the access
 * back if the owner reopens it. Once the {@link REOPEN_DAYS} days are over
 * nothing reads that list any more, so it is deleted instead of kept forever.
 * The clinic, its patients and records stay as they are.
 *
 * Hourly and in batches; several API instances sweeping at once only share
 * the work (each batch deletes what is still there).
 */
@Injectable()
export class ClinicClosureSweeper
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(ClinicClosureSweeper.name);
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<number> | null = null;

  constructor(private readonly dataSource: DataSource) {}

  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.sweep(), SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.running?.catch(() => 0);
  }

  /** One pass; a pass already running is joined instead of doubled. */
  sweep(now = new Date()): Promise<number> {
    this.running ??= this.purge(now)
      .then((deleted) => {
        if (deleted > 0) {
          this.logger.log(
            `Forgot ${deleted} member(s) of clinics past the reopening deadline`,
          );
        }
        return deleted;
      })
      .catch((error: unknown) => {
        this.logger.warn(`Clinic closure sweep failed: ${String(error)}`);
        return 0;
      })
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }

  private async purge(now: Date): Promise<number> {
    // The same instant ClinicsService.reopen compares with: past it, 409.
    const deadline = new Date(now.getTime() - REOPEN_DAYS * DAY_MS);
    let total = 0;
    for (;;) {
      const [, deleted]: [unknown, number] = await this.dataSource.query(
        `DELETE FROM "clinic_closure_members"
          WHERE "id" IN (
            SELECT m."id"
              FROM "clinic_closure_members" m
              JOIN "clinics" c ON c."id" = m."clinicId"
             WHERE c."closedAt" < $1
             LIMIT ${BATCH}
               FOR UPDATE OF m SKIP LOCKED
          )`,
        [deadline],
      );
      total += deleted;
      if (deleted < BATCH) return total;
    }
  }
}
