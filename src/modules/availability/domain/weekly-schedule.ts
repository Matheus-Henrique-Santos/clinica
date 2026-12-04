import { isTimeOfDay, minutesOfDay } from './time-of-day';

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
 * Returns `null` when no usable schedule exists, which callers treat as
 * "hours not enforced". Records saved before hours were validated (e.g.
 * "8:00" or "Monday") are read leniently and never turn into a 500 or into
 * a schedule that silently refuses every booking.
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
  for (const raw of days) {
    const name = String(raw).trim().toLowerCase();
    const weekday = WEEKDAY_NAMES.indexOf(name as WeekdayName);
    if (weekday < 0) {
      continue;
    }
    const override = overrides[name] ?? overrides[raw];
    const start = lenientTime(
      override?.start ?? (hasDefault ? source.workStartTime : null),
    );
    const end = lenientTime(
      override?.end ?? (hasDefault ? source.workEndTime : null),
    );
    if (start === null || end === null || end <= start) {
      continue;
    }
    schedule.set(weekday, { start, end });
  }
  return schedule.size > 0 ? schedule : null;
}

/** Accepts "08:00", "8:00" and "08:00:00"; anything else is unusable. */
function lenientTime(value: string | null | undefined): number | null {
  if (!value) {
    return null;
  }
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const normalized = `${match[1].padStart(2, '0')}:${match[2]}`;
  return isTimeOfDay(normalized) ? minutesOfDay(normalized) : null;
}
