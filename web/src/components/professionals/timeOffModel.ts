import type { SavedTimeOff, TimeOff } from '../../services/schedule.service';
import { agendaLink } from '../agenda/agendaModel';
import { addCalendarDays, clinicDate, clinicInstant, clinicTime, formatClock, formatInstant } from '../../utils/datetime';

const FULL = { day: '2-digit', month: '2-digit', year: 'numeric' } as const;

/** Midnight that opens `date` to the midnight that closes `lastDate`, on the clinic's clock. */
export const wholeDays = (date: string, lastDate: string) => ({
  startsAt: clinicInstant(date, '00:00').toISOString(),
  endsAt: clinicInstant(addCalendarDays(lastDate, 1), '00:00').toISOString(),
});

export const partOfDay = (date: string, from: string, to: string) => ({
  startsAt: clinicInstant(date, from).toISOString(),
  endsAt: clinicInstant(date, to).toISOString(),
});

/**
 * "11/01/2027 a 15/01/2027", "11/01/2027", "11/01/2027, das 13:00 às 18:00" or, for
 * an entry made through the API, "11/01/2027 13:00 a 12/01/2027 09:30".
 */
export function timeOffPeriod({ startsAt, endsAt }: Pick<TimeOff, 'startsAt' | 'endsAt'>): string {
  // The end is exclusive: a midnight end belongs to the day before.
  const last = new Date(new Date(endsAt).getTime() - 1);
  const start = formatInstant(startsAt, FULL);
  const end = formatInstant(last, FULL);
  const sameDay = clinicDate(startsAt) === clinicDate(last);
  if (clinicTime(startsAt) === '00:00' && clinicTime(endsAt) === '00:00') return sameDay ? start : `${start} a ${end}`;
  if (sameDay) return `${start}, das ${formatClock(startsAt)} às ${formatClock(endsAt)}`;
  return `${start} ${formatClock(startsAt)} a ${formatInstant(endsAt, FULL)} ${formatClock(endsAt)}`;
}

/** What to do about the appointments already booked inside a new absence. */
export function conflictNotice(count: number, reason: string): string {
  if (count === 0) return '';
  return count === 1
    ? `1 consulta já marcada cai na ausência “${reason}”. Ela continua na agenda: remarque ou cancele.`
    : `${count} consultas já marcadas caem na ausência “${reason}”. Elas continuam na agenda: remarque ou cancele.`;
}

/** The link that opens the agenda on the first appointment a new absence falls on. */
export function conflictLink(professionalId: string, saved: Pick<SavedTimeOff, 'conflictingAppointments' | 'firstConflict'>) {
  const first = saved.firstConflict;
  if (!first) return null;
  const when = `${formatInstant(first.startTime, FULL)} às ${formatClock(first.startTime)}`;
  return {
    href: agendaLink({ date: clinicDate(first.startTime), professionalId, appointmentId: first.id }),
    label: saved.conflictingAppointments > 1 ? `Ver a primeira na agenda (${when})` : `Ver na agenda (${when})`,
  };
}
