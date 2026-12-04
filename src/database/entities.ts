import { User } from '../modules/auth/entities/user.entity';
import { Clinic } from '../modules/clinics/entities/clinic.entity';
import { Professional } from '../modules/professionals/entities/professional.entity';
import { Patient } from '../modules/patients/entities/patient.entity';
import { Appointment } from '../modules/appointments/entities/appointment.entity';
import { Evolution } from '../modules/clinical-records/entities/evolution.entity';
import { PatientAssessment } from '../modules/clinical-records/entities/patient-assessment.entity';
import { ClinicalAddendum } from '../modules/clinical-records/entities/clinical-addendum.entity';
import { ClinicalAccessLog } from '../modules/clinical-records/entities/clinical-access-log.entity';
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
  Evolution,
  PatientAssessment,
  ClinicalAddendum,
  ClinicalAccessLog,
  ClinicHoliday,
  AppointmentType,
  ProfessionalTimeOff,
];
