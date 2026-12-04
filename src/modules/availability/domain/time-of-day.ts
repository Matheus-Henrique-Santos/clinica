/**
 * Wall-clock times written as `HH:MM` (24h). Working hours are stored this
 * way and only become instants once paired with a date and the clinic's
 * time zone (see zoned-time.ts).
 */
const TIME_OF_DAY = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const MINUTES_PER_DAY = 24 * 60;

export function isTimeOfDay(value: unknown): value is string {
  return typeof value === 'string' && TIME_OF_DAY.test(value);
}

/** Minutes since midnight; throws on anything but a valid `HH:MM`. */
export function minutesOfDay(value: string): number {
  const match = TIME_OF_DAY.exec(value);
  if (!match) {
    throw new Error(`Horário inválido: "${value}" (use HH:MM)`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatTimeOfDay(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
