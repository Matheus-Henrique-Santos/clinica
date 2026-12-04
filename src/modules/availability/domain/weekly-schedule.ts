import { minutesOfDay } from './time-of-day';

export const WEEKDAY_NAMES = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;

export type WeekdayName = (typeof WEEKDAY_NAMES)[number];

/** Minutes since midnight, half-open: [start, end). */
export interface DayWindow {
  start: number;
  end: number;
}

export interface ScheduleSource {
  workDays?: string[] | null;
  workStartTime?: string | null;
  workEndTime?: string | null;
  workSchedule?: Record<string, { start: string; end: string }> | null;
}

/**
 * Weekly working hours of a professional, indexed by weekday (0 = Sunday).
 * A per-day entry in `workSchedule` overrides the default start/end for that
 * day; days missing from `workDays` are off.
 *
 * Returns `null` when no schedule was ever configured, which callers treat
 * as "hours not enforced" so legacy records keep accepting appointments.
 */
export function weeklySchedule(
  source: ScheduleSource,
): Map<number, DayWindow> | null {
  const days = source.workDays ?? [];
  const hasDefault = !!source.workStartTime && !!source.workEndTime;
  const overrides = source.workSchedule ?? {};

  if (days.length === 0 && Object.keys(overrides).length === 0) {
    return null;
  }

  const schedule = new Map<number, DayWindow>();
  for (const name of days) {
    const weekday = WEEKDAY_NAMES.indexOf(name as WeekdayName);
    if (weekday < 0) {
      continue;
    }
    const override = overrides[name];
    const start = override?.start ?? (hasDefault ? source.workStartTime : null);
    const end = override?.end ?? (hasDefault ? source.workEndTime : null);
    if (!start || !end) {
      continue;
    }
    const window = { start: minutesOfDay(start), end: minutesOfDay(end) };
    if (window.end > window.start) {
      schedule.set(weekday, window);
    }
  }
  return schedule;
}
