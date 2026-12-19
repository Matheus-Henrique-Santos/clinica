import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { appConfig } from '../../../config';
import { NotifyDriverName } from '../../../config/env.validation';
import { NotificationService } from '../services/notification.service';

const HOUR_MS = 3_600_000;
/** Patients are told about a day before… */
const REMIND_FROM_MS = 24 * HOUR_MS;
/** …and not when there is no time left to react. */
const REMIND_UNTIL_MS = 2 * HOUR_MS;

interface ReminderRow {
  id: string;
  startTime: Date;
  patientName: string;
  patientEmail: string;
  timeZone: string | null;
}

/**
 * Queues the reminder of every pending or confirmed appointment that starts within a day.
 *
 * A sweep instead of a job delayed at booking time: it always reads the current agenda, so what
 * was cancelled is never reminded and what was moved (one by one, by package or by the shared
 * agenda) is reminded of the new time, with nothing to keep in step with the queue. The claim is
 * one UPDATE, so several API instances sweeping at once do not send twice.
 */
@Injectable()
export class ReminderSweeper
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(ReminderSweeper.name);
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<number> | null = null;

  constructor(
    private readonly dataSource: DataSource,
    private readonly notifications: NotificationService,
  ) {}

  onApplicationBootstrap(): void {
    const { mail, notifications } = appConfig();
    if (notifications.driver === NotifyDriverName.Local && !mail.host) return;
    this.timer = setInterval(
      () => void this.sweep(),
      notifications.reminderSweepIntervalMs,
    );
    this.timer.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.running?.catch(() => 0);
  }

  /** One pass; a pass already running is joined instead of doubled. */
  sweep(now = new Date()): Promise<number> {
    this.running ??= this.queueDue(now)
      .catch((error: unknown) => {
        this.logger.warn(`Reminder sweep failed: ${String(error)}`);
        return 0;
      })
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }

  private async queueDue(now: Date): Promise<number> {
    const [due]: [ReminderRow[], number] = await this.dataSource.query(
      `UPDATE "appointments" a
          SET "remindedStartTime" = a."startTime"
         FROM "patients" p, "clinics" c
        WHERE p."id"::text = a."patientId" AND p."clinicId" = a."clinicId"
          AND c."id"::text = a."clinicId"
          AND c."isActive" AND p."isActive" AND p."email" <> ''
          AND a."status" IN ('pending', 'confirmed')
          AND a."startTime" >= $1 AND a."startTime" <= $2
          AND a."remindedStartTime" IS DISTINCT FROM a."startTime"
        RETURNING a."id", a."startTime", p."firstName" AS "patientName",
                  p."email" AS "patientEmail", c."timeZone"`,
      [
        new Date(now.getTime() + REMIND_UNTIL_MS),
        new Date(now.getTime() + REMIND_FROM_MS),
      ],
    );

    let queued = 0;
    for (const row of due) {
      try {
        await this.notifications.scheduleReminder({
          appointmentId: row.id,
          patientName: row.patientName,
          patientEmail: row.patientEmail,
          appointmentDate: row.startTime.toISOString(),
          timeZone: row.timeZone ?? undefined,
        });
        queued++;
      } catch (error) {
        // Queue out of reach: given back, so that the next pass tries again.
        this.logger.warn(`Reminder of ${row.id} not queued: ${String(error)}`);
        await this.dataSource.query(
          `UPDATE "appointments" SET "remindedStartTime" = NULL WHERE "id" = $1`,
          [row.id],
        );
      }
    }
    return queued;
  }
}
