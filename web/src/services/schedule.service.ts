import api from './api';

export type HolidayType = 'national' | 'optional' | 'state' | 'municipal' | 'closure';

/** One day of the clinic calendar (national + clinic holidays merged). */
export interface CalendarHoliday {
  /** Civil date, YYYY-MM-DD. */
  date: string;
  name: string;
  type: HolidayType;
  /** No appointments are offered on this day. */
  closed: boolean;
  source: 'national' | 'clinic';
}

/** A holiday or closure the clinic registered itself. */
export interface ClinicHoliday {
  id: string;
  name: string;
  type: 'state' | 'municipal' | 'closure';
  startDate: string;
  /** Last day, inclusive. */
  endDate: string;
  recurringYearly: boolean;
}

export type ClinicHolidayPayload = Omit<ClinicHoliday, 'id'>;

export interface AppointmentType {
  id: string;
  clinicId: string;
  name: string;
  durationMinutes: number;
  /** Suggested price of the session, in reais. */
  defaultPrice: number | null;
  isActive: boolean;
}

export type AppointmentTypePayload = Pick<AppointmentType, 'name' | 'durationMinutes' | 'defaultPrice'>;

/** A period in which a professional takes no appointments. */
export interface TimeOff {
  id: string;
  /** Instants; a whole day runs from midnight to midnight on the clinic's clock. */
  startsAt: string;
  endsAt: string;
  reason: string;
}

/** A new absence, with the booked appointments it falls on (they stay booked). */
export interface SavedTimeOff extends TimeOff {
  conflictingAppointments: number;
  /** The earliest of them, for the notice to open the agenda on its day; null when none. */
  firstConflict: { id: string; startTime: string } | null;
}

export type TimeOffPayload = Omit<TimeOff, 'id'>;

export const scheduleService = {
  /** Absences that end on or after `from` (YYYY-MM-DD), the next one first. */
  async timeOff(clinicId: string, professionalId: string, from: string) {
    const response = await api.get<TimeOff[]>(`/clinics/${clinicId}/professionals/${professionalId}/time-off`, {
      params: { from },
    });
    return response.data;
  },

  /** Also answers how many booked appointments the absence overlaps, and the first of them; none is cancelled. */
  async createTimeOff(clinicId: string, professionalId: string, payload: TimeOffPayload) {
    const response = await api.post<SavedTimeOff>(
      `/clinics/${clinicId}/professionals/${professionalId}/time-off`,
      payload,
    );
    return response.data;
  },

  async removeTimeOff(clinicId: string, professionalId: string, id: string) {
    await api.delete(`/clinics/${clinicId}/professionals/${professionalId}/time-off/${id}`);
  },

  async clinicHolidays(clinicId: string) {
    const response = await api.get<ClinicHoliday[]>(`/clinics/${clinicId}/holidays/custom`);
    return response.data;
  },

  async createClinicHoliday(clinicId: string, payload: ClinicHolidayPayload) {
    const response = await api.post<ClinicHoliday>(`/clinics/${clinicId}/holidays/custom`, payload);
    return response.data;
  },

  async updateClinicHoliday(clinicId: string, id: string, payload: ClinicHolidayPayload) {
    const response = await api.put<ClinicHoliday>(`/clinics/${clinicId}/holidays/custom/${id}`, payload);
    return response.data;
  },

  async removeClinicHoliday(clinicId: string, id: string) {
    await api.delete(`/clinics/${clinicId}/holidays/custom/${id}`);
  },

  /** Holidays and closures day by day, `from` and `to` inclusive (YYYY-MM-DD). */
  async holidays(clinicId: string, from: string, to: string) {
    const response = await api.get<CalendarHoliday[]>(`/clinics/${clinicId}/holidays`, {
      params: { from, to },
    });
    return response.data;
  },

  /** Deactivated types included: past and booked appointments still point at them. */
  async appointmentTypes(clinicId: string) {
    const response = await api.get<AppointmentType[]>(`/clinics/${clinicId}/appointment-types`, {
      params: { includeInactive: true },
    });
    return response.data;
  },

  async createAppointmentType(clinicId: string, payload: AppointmentTypePayload) {
    const response = await api.post<AppointmentType>(`/clinics/${clinicId}/appointment-types`, payload);
    return response.data;
  },

  async updateAppointmentType(
    clinicId: string,
    id: string,
    payload: Partial<AppointmentTypePayload & Pick<AppointmentType, 'isActive'>>,
  ) {
    const response = await api.put<AppointmentType>(`/clinics/${clinicId}/appointment-types/${id}`, payload);
    return response.data;
  },
};
