/**
 * Formatting helpers for the home screen. Times are shown on the clinic's
 * clock (the API sends its IANA zone), not the browser's.
 */

/** YYYY-MM-DD shifted by whole days, without going through local time. */
export function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + days));
  return shifted.toISOString().slice(0, 10);
}

/** The calendar date `instant` falls on in `timeZone`. */
export function dateIn(timeZone: string, instant: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}

export function formatTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

/** "quinta-feira, 4 de março" for a YYYY-MM-DD. */
export function formatLongDate(date: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(`${date}T00:00:00Z`));
}

/** "qui" + "4" for the week strip. */
export function formatShortDay(date: string): { weekday: string; day: string } {
  const instant = new Date(`${date}T00:00:00Z`);
  return {
    weekday: new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short' }).format(instant).replace('.', ''),
    day: String(instant.getUTCDate()),
  };
}

export function formatShortDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone, day: '2-digit', month: '2-digit' }).format(new Date(iso));
}

export function greeting(hour: number): string {
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function formatRate(rate: number | null): string {
  if (rate === null) return '—';
  return `${(rate * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
}

/**
 * Index of the first appointment that has not started yet, or -1. Only
 * meaningful when the dashboard shows today.
 */
export function nextIndex(items: ReadonlyArray<{ startTime: string }>, now: Date): number {
  return items.findIndex((item) => new Date(item.startTime).getTime() > now.getTime());
}
