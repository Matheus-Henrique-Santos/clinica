export const UserRole = {
  ADMIN: 'admin',
  CLINIC_OWNER: 'clinic_owner',
  PROFESSIONAL: 'professional',
  RECEPTIONIST: 'receptionist',
  PATIENT: 'patient',
} as const;

export type UserRole = typeof UserRole[keyof typeof UserRole];

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  clinicId?: string;
  isActive: boolean;
}

export interface Clinic {
  id: string;
  name: string;
  email: string;
  phone: string;
  address?: string;
  ownerUserId: string;
  numberOfRooms: number;
  numberOfProfessionals: number;
  numberOfPatients: number;
  isActive: boolean;
  createdAt: Date;
}

export interface Professional {
  id: string;
  clinicId: string;
  userId?: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  specialty: string;
  licenseNumber?: string;
  crp?: string;
  workDays?: string[];
  workStartTime?: string;
  workEndTime?: string;
  workSchedule?: Record<string, { start: string; end: string }> | null;
  /** Patients seen at the same time (1 = no overlap). */
  maxConcurrentAppointments?: number;
  isActive: boolean;
}

export interface Patient {
  id: string;
  clinicId: string;
  userId?: string;
  firstName: string;
  lastName?: string;
  cpf?: string;
  rg?: string;
  dateOfBirth?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  healthInsurance?: string;
  healthInsuranceNumber?: string;
  emergencyContact?: string;
  emergencyPhone?: string;
  diagnosis?: string;
  isActive: boolean;
}

export const AppointmentStatus = {
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  NO_SHOW: 'no_show',
  NO_SHOW_WITHOUT_WARNING: 'no_show_without_warning',
  RESCHEDULED: 'rescheduled',
} as const;

export type AppointmentStatus = typeof AppointmentStatus[keyof typeof AppointmentStatus];

export interface Appointment {
  id: string;
  clinicId: string;
  professionalId: string;
  patientId?: string;
  roomId?: string;
  appointmentTypeId?: string | null;
  startTime: Date;
  endTime: Date;
  status: AppointmentStatus;
  notes?: string;
  isActive: boolean;
  createdAt: Date;
}

export type RecordStatus = 'draft' | 'signed';
/** `verified`: content matches the hash stored at signing. */
export type RecordIntegrity = 'unsigned' | 'verified' | 'mismatch' | 'legacy';

export interface ClinicalAddendum {
  id: string;
  authorUserId: string;
  authorName: string;
  text: string;
  createdAt: string;
}

interface SignableRecord {
  id: string;
  clinicId: string;
  patientId: string;
  professionalId: string;
  authorUserId: string | null;
  status: RecordStatus;
  /** Written before signatures existed: shared and read-only, never signed. */
  legacy: boolean;
  signedAt: string | null;
  painLevel: number | null;
  integrity: RecordIntegrity;
  addenda: ClinicalAddendum[];
  createdAt: string;
  updatedAt: string;
}

/** Session note in SOAP format. */
export interface Evolution extends SignableRecord {
  appointmentId: string;
  /** Session day, `YYYY-MM-DD`. */
  evolutionDate: string;
  subjective: string | null;
  objective: string | null;
  assessment: string | null;
  plan: string | null;
  notes: string | null;
}

export type AssessmentKind = 'initial' | 'reassessment';

/** Anamnesis and physical assessment. */
export interface PatientAssessment extends SignableRecord {
  appointmentId: string | null;
  kind: AssessmentKind;
  assessmentDate: string;
  chiefComplaint: string | null;
  historyOfPresentIllness: string | null;
  pastHistory: string | null;
  medications: string | null;
  physicalExam: string | null;
  functionalDiagnosis: string | null;
  goals: string | null;
  treatmentPlan: string | null;
}

export interface PatientChart {
  patient: { id: string; firstName: string; lastName?: string; dateOfBirth: string | null };
  assessments: PatientAssessment[];
  evolutions: Evolution[];
}

export interface AccessLogEntry {
  id: string;
  action: 'list' | 'view' | 'create' | 'update' | 'sign' | 'addendum' | 'discard';
  recordType: 'evolution' | 'assessment' | 'patient_record';
  recordId: string | null;
  createdAt: string;
  userId: string;
  userName: string;
}

export interface AuthResponse {
  access_token: string;
  user: User;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}
