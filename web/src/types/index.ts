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
  /** Package of sessions this one belongs to. */
  seriesId?: string | null;
  startTime: Date;
  endTime: Date;
  status: AppointmentStatus;
  notes?: string;
  isActive: boolean;
  createdAt: Date;
}

export interface Evolution {
  id: string;
  clinicId: string;
  appointmentId: string;
  patientId: string;
  professionalId: string;
  evolutionDate: Date;
  findings?: string;
  diagnosis?: string;
  treatment?: string;
  notes?: string;
  attachments?: string[];
  isActive: boolean;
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
