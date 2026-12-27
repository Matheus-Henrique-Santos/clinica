import type { EventInput } from '@fullcalendar/core';
import { AppointmentStatus } from '../../types';
import type { Appointment, Patient, Professional } from '../../types';
import type { AvailableSlot } from '../../services/appointments.service';
import type { CalendarHoliday } from '../../services/schedule.service';
import type { BadgeProps } from '../ui/Badge';
import { addCalendarDays, clinicDate, clinicInstant, clinicTime } from '../../utils/datetime';

/**
 * Pure mapping between API data and calendar events. Kept free of React and
 * FullCalendar instances so the agenda rules are unit-tested in isolation.
 */

/** Distinguishable on white and on the dark surface; text on top is white. */
export const PROFESSIONAL_COLORS = [
  '#0f766e', // teal (primary)
  '#6d28d9', // violet
  '#c2410c', // orange
  '#1d4ed8', // blue
  '#be185d', // pink
  '#4d7c0f', // olive
  '#0e7490', // cyan
  '#a16207', // amber
] as const;

export const statusLabels: Record<AppointmentStatus, string> = {
  [AppointmentStatus.PENDING]: 'Pendente',
  [AppointmentStatus.CONFIRMED]: 'Confirmado',
  [AppointmentStatus.COMPLETED]: 'Realizado',
  [AppointmentStatus.CANCELLED]: 'Cancelado',
  [AppointmentStatus.NO_SHOW]: 'Faltou',
  [AppointmentStatus.NO_SHOW_WITHOUT_WARNING]: 'Faltou sem aviso',
  [AppointmentStatus.RESCHEDULED]: 'Reagendado',
};

export const statusTones: Record<AppointmentStatus, BadgeProps['tone']> = {
  [AppointmentStatus.PENDING]: 'warning',
  [AppointmentStatus.CONFIRMED]: 'primary',
  [AppointmentStatus.COMPLETED]: 'success',
  [AppointmentStatus.CANCELLED]: 'danger',
  [AppointmentStatus.NO_SHOW]: 'neutral',
  [AppointmentStatus.NO_SHOW_WITHOUT_WARNING]: 'neutral',
  [AppointmentStatus.RESCHEDULED]: 'accent',
};

const OPEN_STATUSES: ReadonlySet<AppointmentStatus> = new Set([
  AppointmentStatus.PENDING,
  AppointmentStatus.CONFIRMED,
]);

/** Only appointments still ahead of the visit can be moved or resized. */
export function isMovable(status: AppointmentStatus): boolean {
  return OPEN_STATUSES.has(status);
}

/** A stable color per professional (ordered by id, so filters never repaint). */
export function professionalColorMap(professionals: Professional[] | undefined): Map<string, string> {
  const map = new Map<string, string>();
  [...(professionals ?? [])]
    .sort((a, b) => a.id.localeCompare(b.id))
    .forEach((p, i) => map.set(p.id, PROFESSIONAL_COLORS[i % PROFESSIONAL_COLORS.length]));
  return map;
}

export function personName(person: Pick<Patient, 'firstName' | 'lastName'> | undefined): string {
  return person ? `${person.firstName} ${person.lastName ?? ''}`.trim() : '';
}

export interface AppointmentEventProps {
  kind: 'appointment';
  appointment: Appointment;
  patientName: string;
  professionalName: string;
}

/** The patient's name comes with each listed appointment (patientName). */
export interface AgendaLookups {
  professionals: Map<string, Professional>;
  colors: Map<string, string>;
}

export function toAppointmentEvent(appointment: Appointment, lookups: AgendaLookups): EventInput {
  const professional = lookups.professionals.get(appointment.professionalId);
  const patientName = appointment.patientId ? appointment.patientName || 'Paciente' : 'Contato pendente';
  const extendedProps: AppointmentEventProps = {
    kind: 'appointment',
    appointment,
    patientName,
    professionalName: personName(professional) || 'Profissional',
  };

  return {
    id: appointment.id,
    title: patientName,
    start: appointment.startTime,
    end: appointment.endTime,
    color: lookups.colors.get(appointment.professionalId) ?? PROFESSIONAL_COLORS[0],
    editable: isMovable(appointment.status),
    classNames: ['ca-event', `ca-event--${appointment.status}`],
    extendedProps,
  };
}

/**
 * Holidays become labelled all-day background events. Closed days are
 * shaded; optional holidays the clinic works on are only labelled.
 */
export function toHolidayEvents(holidays: CalendarHoliday[]): EventInput[] {
  return holidays.map((holiday) => ({
    id: `holiday-${holiday.date}-${holiday.name}`,
    title: holiday.name,
    start: holiday.date,
    allDay: true,
    display: 'background',
    classNames: ['ca-holiday', holiday.closed ? 'ca-holiday--closed' : 'ca-holiday--open'],
  }));
}

/** Free places of the selected professional, shown behind the grid. */
export function toFreeSlotEvents(slots: AvailableSlot[]): EventInput[] {
  return slots.map((slot) => ({
    id: `free-${slot.start}`,
    start: slot.start,
    end: slot.end,
    display: 'background',
    classNames: ['ca-free-slot'],
  }));
}

/** Days (YYYY-MM-DD) on which the clinic does not take appointments. */
export function closedDays(holidays: CalendarHoliday[] | undefined): Set<string> {
  return new Set((holidays ?? []).filter((h) => h.closed).map((h) => h.date));
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Civil date of an instant on the clinic's clock (not the browser's). */
export function localDate(date: Date): string {
  return clinicDate(date);
}

/** "HH:mm" of an instant on the clinic's clock. */
export function localTime(date: Date): string {
  return clinicTime(date);
}

/** Whether [start, end) touches a closed day of the clinic's calendar. */
export function touchesClosedDay(start: Date, end: Date, closed: Set<string>): boolean {
  const last = clinicDate(new Date(Math.max(start.getTime(), end.getTime() - 1)));
  for (let day = clinicDate(start); day <= last; day = addCalendarDays(day, 1)) {
    if (closed.has(day)) {
      return true;
    }
  }
  return false;
}

export interface VisibleRange {
  start: Date;
  /** Exclusive, as FullCalendar reports it. */
  end: Date;
}

/**
 * Availability query for the visible window: starts today at the earliest
 * (past slots are never offered) and covers at most `maxDays`.
 */
export function freeSlotWindow(range: VisibleRange, today: Date, maxDays = 60): { from: string; days: number } | null {
  const startOfToday = clinicInstant(clinicDate(today), '00:00');
  const from = range.start > startOfToday ? range.start : startOfToday;
  const days = Math.round((range.end.getTime() - from.getTime()) / 86_400_000);
  if (days < 1) {
    return null;
  }
  return { from: localDate(from), days: Math.min(days, maxDays) };
}

/**
 * Visible hours of the time grid: the earliest start and latest end among
 * the professionals' working hours, padded by one hour, within 06:00–22:00.
 */
export function visibleHours(professionals: Professional[] | undefined): { slotMinTime: string; slotMaxTime: string } {
  const toMinutes = (time: string) => {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
  };
  const ranges: [number, number][] = [];
  for (const p of professionals ?? []) {
    if (p.workSchedule) {
      Object.values(p.workSchedule).forEach(({ start, end }) => ranges.push([toMinutes(start), toMinutes(end)]));
    } else if (p.workStartTime && p.workEndTime) {
      ranges.push([toMinutes(p.workStartTime), toMinutes(p.workEndTime)]);
    }
  }
  if (ranges.length === 0) {
    return { slotMinTime: '07:00:00', slotMaxTime: '20:00:00' };
  }
  const min = Math.max(6 * 60, Math.min(...ranges.map(([s]) => s)) - 60);
  const max = Math.min(22 * 60, Math.max(...ranges.map(([, e]) => e)) + 60);
  const hour = (minutes: number) => `${pad(Math.floor(minutes / 60))}:00:00`;
  return { slotMinTime: hour(min), slotMaxTime: hour(Math.ceil(max / 60) * 60) };
}

/** API error message, flattened (class-validator returns a list). */
export function apiErrorMessage(error: unknown, fallback = 'Tente novamente'): string {
  const response = (error as { response?: { status?: number; data?: { message?: unknown } } })?.response;
  // An unexpected failure only says "Internal server error".
  if (response?.status === 500) return fallback;
  const message = response?.data?.message;
  if (Array.isArray(message)) {
    return message.join(' · ');
  }
  return typeof message === 'string' && message ? message : fallback;
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export interface BusinessHoursEntry {
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
}

/**
 * Working hours of one professional in FullCalendar's format, read like the
 * API does: `workDays` picks the days and `workSchedule` overrides the hours
 * of a day. `undefined` when no hours are set (nothing is shaded as closed).
 */
export function businessHoursOf(professional: Professional | undefined): BusinessHoursEntry[] | undefined {
  if (!professional) {
    return undefined;
  }
  const entries: BusinessHoursEntry[] = [];
  for (const raw of professional.workDays ?? []) {
    const name = raw.trim().toLowerCase();
    const weekday = WEEKDAYS.indexOf(name);
    const hours = professional.workSchedule?.[name] ?? {
      start: professional.workStartTime,
      end: professional.workEndTime,
    };
    if (weekday >= 0 && hours.start && hours.end && hours.end > hours.start) {
      entries.push({ daysOfWeek: [weekday], startTime: hours.start, endTime: hours.end });
    }
  }
  return entries.length > 0 ? entries : undefined;
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/** Matches name (accent-insensitive), CPF or phone digits. */
export function matchesPatient(patient: Patient, query: string): boolean {
  const q = normalize(query.trim());
  if (!q) {
    return true;
  }
  if (normalize(personName(patient)).includes(q)) {
    return true;
  }
  const digits = q.replace(/\D/g, '');
  return digits.length >= 3 && [patient.cpf, patient.phone].some((v) => v?.replace(/\D/g, '').includes(digits));
}

/** Where a link into the agenda points: a day, whose agenda, and the session to stand out. */
export interface AgendaFocus {
  /** YYYY-MM-DD on the clinic's clock. */
  date?: string;
  professionalId?: string;
  appointmentId?: string;
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The agenda on the day of a session, filtered to its professional, with the session highlighted. */
export function agendaLink(focus: AgendaFocus): string {
  const params = new URLSearchParams();
  if (focus.date) params.set('date', focus.date);
  if (focus.professionalId) params.set('professional', focus.professionalId);
  if (focus.appointmentId) params.set('appointment', focus.appointmentId);
  const query = params.toString();
  return query ? `/appointments?${query}` : '/appointments';
}

/** Reads a link made by agendaLink; anything malformed is left out, not guessed at. */
export function readAgendaFocus(params: URLSearchParams): AgendaFocus {
  const date = params.get('date') ?? '';
  const [year, month, day] = date.split('-').map(Number);
  const real =
    DAY_PATTERN.test(date) &&
    new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) === date;
  const id = (name: string) => {
    const value = params.get(name) ?? '';
    return ID_PATTERN.test(value) ? value : undefined;
  };
  return {
    date: real ? date : undefined,
    professionalId: id('professional'),
    appointmentId: id('appointment'),
  };
}
