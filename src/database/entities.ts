import { User } from '../modules/auth/entities/user.entity';
import { Clinic } from '../modules/clinics/entities/clinic.entity';
import { Professional } from '../modules/professionals/entities/professional.entity';
import { Patient } from '../modules/patients/entities/patient.entity';
import { Appointment } from '../modules/appointments/entities/appointment.entity';
import { AppointmentSeries } from '../modules/appointments/entities/appointment-series.entity';
import { Evolution } from '../modules/evolution/entities/evolution.entity';
import { ClinicHoliday } from '../modules/holidays/entities/clinic-holiday.entity';
import { AppointmentType } from '../modules/availability/entities/appointment-type.entity';
import { ProfessionalTimeOff } from '../modules/availability/entities/professional-time-off.entity';

/**
 * Every persisted entity, listed explicitly so the same set works from
 * compiled `dist/`, ts-node (migrations CLI, seed) and ts-jest (e2e).
 */
export const entities = [
  User,
  Clinic,
  Professional,
  Patient,
  Appointment,
  AppointmentSeries,
  Evolution,
  ClinicHoliday,
  AppointmentType,
  ProfessionalTimeOff,
];
