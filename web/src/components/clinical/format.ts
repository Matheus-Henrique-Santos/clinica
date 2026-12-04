/** `2027-04-06` → `06/04/2027`, without passing through a time zone. */
export function formatCalendarDate(date: string): string {
  const [year, month, day] = date.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

export function formatDateTime(instant: string): string {
  return new Date(instant).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** Today in the browser's zone as `YYYY-MM-DD`. */
export function todayIso(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Blank strings become null so the API can tell "cleared" from "kept". */
export function nullIfBlank(value: string | undefined | null): string | null {
  return value && value.trim() ? value.trim() : null;
}

export function painFromInput(value: string): number | null {
  return value === '' ? null : Number(value);
}
