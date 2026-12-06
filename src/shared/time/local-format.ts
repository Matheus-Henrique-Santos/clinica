/**
 * Dates shown to people (e-mails, reports) in the clinic's time zone, never in
 * the time zone of the server process: a container on UTC would otherwise
 * send "consulta às 12:00" for a 09:00 appointment in São Paulo.
 */

export const DEFAULT_TIME_ZONE = 'America/Sao_Paulo';

export type LocalFormat = 'date' | 'time' | 'long';

const OPTIONS: Record<LocalFormat, Intl.DateTimeFormatOptions> = {
  date: { day: '2-digit', month: '2-digit', year: 'numeric' },
  time: { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
  long: {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  },
};

const cache = new Map<string, Intl.DateTimeFormat>();

export function formatLocal(
  instant: Date,
  timeZone: string | null | undefined,
  format: LocalFormat,
): string {
  const zone = timeZone || DEFAULT_TIME_ZONE;
  const key = `${zone}|${format}`;
  let formatter = cache.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('pt-BR', {
      ...OPTIONS[format],
      timeZone: zone,
    });
    cache.set(key, formatter);
  }
  return formatter.format(instant);
}
