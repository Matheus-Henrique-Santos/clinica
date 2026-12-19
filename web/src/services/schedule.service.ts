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
  /** Suggested price of the session, in reais. */
  defaultPrice: number | null;
  isActive: boolean;
}

export type AppointmentTypePayload = Pick<AppointmentType, 'name' | 'durationMinutes' | 'defaultPrice'>;

export const scheduleService = {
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
