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
  /** Signed in with the password the owner handed out: the API only lets them change it. */
  mustChangePassword?: boolean;
}

export interface Clinic {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  ownerUserId: string;
  /** IANA zone every date of the clinic is read in. */
  timeZone: string;
  /** Closed on Carnaval and Corpus Christi. */
  observesOptionalHolidays: boolean;
  /** The owner's consent to use the AI assistant on the records. */
  aiEnabled: boolean;
  aiEnabledAt?: string | null;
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
  /** The patient refused the AI assistant on their record. */
  aiOptOut?: boolean;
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
  /** Package of sessions this one belongs to. */
  seriesId?: string | null;
  /** Filled by the agenda listing; absent on other endpoints. */
  patientName?: string | null;
  startTime: Date;
  endTime: Date;
  status: AppointmentStatus;
  notes?: string;
  /** Price in reais. */
  value?: number | null;
  /** When done or no-show was marked; undoing it is possible for a short while. */
  outcomeAt?: string | null;
  isActive: boolean;
  createdAt: Date;
}

export type RecordStatus = 'draft' | 'signed';
export type RecordType = 'evolution' | 'assessment';
/** Result of re-hashing a signed record; null for drafts. */
export type RecordIntegrity = 'ok' | 'altered' | 'unverified' | null;

export interface Addendum {
  id: string;
  text: string;
  authorUserId: string;
  authorName: string | null;
  createdAt: string;
}

interface SignedRecord {
  id: string;
  clinicId: string;
  patientId: string;
  professionalId: string;
  professionalName?: string | null;
  status: RecordStatus;
  authorUserId: string | null;
  signedAt: string | null;
  signedByUserId: string | null;
  integrity?: RecordIntegrity;
  addenda?: Addendum[];
  createdAt: string;
  updatedAt: string;
}

/** SOAP note of one session. */
export interface Evolution extends SignedRecord {
  appointmentId: string;
  /** Session day, YYYY-MM-DD. */
  evolutionDate: string;
  subjective: string | null;
  objective: string | null;
  assessment: string | null;
  plan: string | null;
}

export type AssessmentKind = 'initial' | 'reassessment';

export interface Assessment extends SignedRecord {
  kind: AssessmentKind;
  assessmentDate: string;
  chiefComplaint: string | null;
  historyOfPresentIllness: string | null;
  pastHistory: string | null;
  medications: string | null;
  allergies: string | null;
  physicalExam: string | null;
  functionalTests: string | null;
  physioDiagnosis: string | null;
  goals: string | null;
}

export interface AuthResponse {
  access_token: string;
  user: User;
  /** The clinic's IANA zone (login only). */
  timeZone?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}
