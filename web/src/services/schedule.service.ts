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

export interface AppointmentType {
  id: string;
  clinicId: string;
  name: string;
  durationMinutes: number;
  isActive: boolean;
}

export const scheduleService = {
  /** Holidays and closures day by day, `from` and `to` inclusive (YYYY-MM-DD). */
  async holidays(clinicId: string, from: string, to: string) {
    const response = await api.get<CalendarHoliday[]>(`/clinics/${clinicId}/holidays`, {
      params: { from, to },
    });
    return response.data;
  },

  async appointmentTypes(clinicId: string) {
    const response = await api.get<AppointmentType[]>(`/clinics/${clinicId}/appointment-types`);
    return response.data;
  },
};
