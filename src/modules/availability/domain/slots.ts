/** Half-open interval of epoch milliseconds: [start, end). */
export interface Interval {
  start: number;
  end: number;
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * Highest number of `intervals` running at the same moment inside `range`.
 * Back-to-back intervals (one ends exactly when the next starts) do not
 * overlap, so 09:00–10:00 followed by 10:00–11:00 peaks at 1.
 */
export function peakConcurrency(
  intervals: readonly Interval[],
  range: Interval,
): number {
  const events: Array<[number, number]> = [];
  for (const i of intervals) {
    if (!overlaps(i, range)) {
      continue;
    }
    events.push([Math.max(i.start, range.start), +1]);
    events.push([Math.min(i.end, range.end), -1]);
  }
  // Ends before starts at the same instant.
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  let current = 0;
  let peak = 0;
  for (const [, delta] of events) {
    current += delta;
    peak = Math.max(peak, current);
  }
  return peak;
}

export interface SlotQuery {
  /** Working windows for the period, already converted to instants. */
  windows: readonly Interval[];
  /** Active appointments of the professional. */
  busy: readonly Interval[];
  /** Time off, closures: no slot may touch these. */
  blocked: readonly Interval[];
  /** Appointments the professional can run at the same time (≥ 1). */
  capacity: number;
  durationMs: number;
  stepMs: number;
  /** Slots starting before this instant are skipped (e.g. "now"). */
  notBefore: number;
  limit: number;
}

export interface FreeSlot extends Interval {
  /** Places still open in this slot (capacity − peak already booked). */
  remaining: number;
}

/**
 * Candidate starts every `stepMs` from the beginning of each window; a slot
 * is free when it fits the window, avoids every blocked interval and keeps
 * the booked peak below capacity.
 */
export function freeSlots(query: SlotQuery): FreeSlot[] {
  const slots: FreeSlot[] = [];
  const windows = [...query.windows].sort((a, b) => a.start - b.start);

  for (const window of windows) {
    for (
      let start = window.start;
      start + query.durationMs <= window.end;
      start += query.stepMs
    ) {
      if (start < query.notBefore) {
        continue;
      }
      const slot = { start, end: start + query.durationMs };
      if (query.blocked.some((b) => overlaps(b, slot))) {
        continue;
      }
      const booked = peakConcurrency(query.busy, slot);
      if (booked < query.capacity) {
        slots.push({ ...slot, remaining: query.capacity - booked });
        if (slots.length >= query.limit) {
          return slots;
        }
      }
    }
  }
  return slots;
}
