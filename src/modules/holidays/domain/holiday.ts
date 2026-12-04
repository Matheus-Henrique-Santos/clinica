import type { CalendarDate } from './calendar-date';

/**
 * - `national`: feriado nacional por lei — a clínica não abre.
 * - `optional`: ponto facultativo nacional (Carnaval, Corpus Christi) — cada
 *   clínica decide se fecha (`Clinic.observesOptionalHolidays`).
 * - `state` / `municipal`: feriados locais cadastrados pela clínica.
 * - `closure`: bloqueio da própria clínica (recesso, reforma, evento).
 */
export enum HolidayType {
  NATIONAL = 'national',
  OPTIONAL = 'optional',
  STATE = 'state',
  MUNICIPAL = 'municipal',
  CLOSURE = 'closure',
}

export interface Holiday {
  date: CalendarDate;
  name: string;
  type: HolidayType;
}
