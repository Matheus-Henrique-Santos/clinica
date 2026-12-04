import {
  addDays,
  CalendarDate,
  weekday,
} from '../../holidays/domain/calendar-date';
import {
  AvailabilityContext,
  BookingViolation,
  bookingViolation,
} from './booking-rules';
import { Interval } from './slots';
import { zonedInstant } from './zoned-time';

/** Longest stretch a package may span, so a nearly full agenda terminates. */
export const MAX_SERIES_SPAN_DAYS = 180;
export const MAX_SERIES_SESSIONS = 60;

export interface SeriesRule {
  /** First day considered (clinic's local date). */
  startDate: CalendarDate;
  /** Weekdays with a session, 0 = Sunday. */
  weekdays: readonly number[];
  /** Local start time, minutes since midnight. */
  startMinutes: number;
  durationMinutes: number;
  sessions: number;
}

export type SkipReason = BookingViolation | { kind: 'past' };

export type SeriesOccurrence =
  | { date: CalendarDate; start: Date; end: Date; status: 'scheduled' }
  | {
      date: CalendarDate;
      start: Date;
      end: Date;
      status: 'skipped';
      reason: SkipReason;
    };

export interface SeriesPlan {
  occurrences: SeriesOccurrence[];
  scheduled: number;
  /** False when the span ran out before every session found a place. */
  complete: boolean;
  /** Last day examined. */
  until: CalendarDate;
}

/** Last day the planner may look at for a rule. */
export function seriesHorizon(rule: SeriesRule): CalendarDate {
  return addDays(rule.startDate, MAX_SERIES_SPAN_DAYS - 1);
}

/**
 * Lays out a package of sessions on the chosen weekdays and time, skipping
 * days the clinic is closed, the professional is away or full, and any
 * time already past. Skipped days are reported with the reason so the
 * reception can see why a session moved further out. Uses the same rule as
 * a single booking, so every planned session is bookable.
 */
export function planSeries(
  context: AvailabilityContext,
  rule: SeriesRule,
  now: Date,
): SeriesPlan {
  const days = new Set(rule.weekdays);
  const durationMs = rule.durationMinutes * 60_000;
  const horizon = seriesHorizon(rule);
  // Planned sessions count against capacity like existing bookings.
  const busy: Interval[] = [...context.busy];
  const occurrences: SeriesOccurrence[] = [];
  let scheduled = 0;
  let date = rule.startDate;

  for (
    ;
    date <= horizon && scheduled < rule.sessions;
    date = addDays(date, 1)
  ) {
    if (!days.has(weekday(date))) {
      continue;
    }
    const start = zonedInstant(date, rule.startMinutes, context.timeZone);
    const end = new Date(start.getTime() + durationMs);
    const slot = { start: start.getTime(), end: end.getTime() };

    const reason: SkipReason | null =
      slot.start < now.getTime()
        ? { kind: 'past' }
        : bookingViolation({ ...context, busy }, slot);

    if (reason) {
      occurrences.push({ date, start, end, status: 'skipped', reason });
      continue;
    }
    busy.push(slot);
    occurrences.push({ date, start, end, status: 'scheduled' });
    scheduled++;
  }

  return {
    occurrences,
    scheduled,
    complete: scheduled === rule.sessions,
    until: scheduled === rule.sessions ? addDays(date, -1) : horizon,
  };
}

/** Human-readable reason, in the words the reception uses. */
export function skipReasonText(reason: SkipReason): string {
  switch (reason.kind) {
    case 'past':
      return 'Horário já passou';
    case 'closed':
      return `Clínica fechada: ${reason.name}`;
    case 'outside-hours':
      return 'Fora da jornada do profissional';
    case 'time-off':
      return `Profissional ausente (${reason.reason})`;
    case 'capacity':
      return reason.capacity === 1
        ? 'Profissional já tem atendimento'
        : `Lotado (${reason.booked} de ${reason.capacity} vagas)`;
  }
}
