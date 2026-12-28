import { User } from '../modules/auth/entities/user.entity';
import { AiUsage } from '../modules/ai/entities/ai-usage.entity';
import { PatientRecordChunk } from '../modules/ai/entities/patient-record-chunk.entity';
import { PatientChatMessage } from '../modules/ai/entities/patient-chat-message.entity';
import { Clinic } from '../modules/clinics/entities/clinic.entity';
import { ClinicClosureMember } from '../modules/clinics/entities/clinic-closure-member.entity';
import { Professional } from '../modules/professionals/entities/professional.entity';
import { Patient } from '../modules/patients/entities/patient.entity';
import { Appointment } from '../modules/appointments/entities/appointment.entity';
import { AppointmentSeries } from '../modules/appointments/entities/appointment-series.entity';
import { AppointmentStatusChange } from '../modules/appointments/entities/appointment-status-change.entity';
import { Evolution } from '../modules/evolution/entities/evolution.entity';
import { ClinicalAssessment } from '../modules/evolution/entities/clinical-assessment.entity';
import { ClinicalAddendum } from '../modules/evolution/entities/clinical-addendum.entity';
import { ClinicalAccessLog } from '../modules/evolution/entities/clinical-access-log.entity';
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
  ClinicClosureMember,
  Professional,
  Patient,
  Appointment,
  AppointmentSeries,
  AppointmentStatusChange,
  Evolution,
  ClinicalAssessment,
  ClinicalAddendum,
  ClinicalAccessLog,
  AiUsage,
  PatientRecordChunk,
  PatientChatMessage,
  ClinicHoliday,
  AppointmentType,
  ProfessionalTimeOff,
];
