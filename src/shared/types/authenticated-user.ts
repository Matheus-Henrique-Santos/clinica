import type { Request } from 'express';
import type { UserRole } from '../../modules/auth/entities/user.entity';

/** Shape attached to `request.user` by the JWT strategy. */
export interface AuthenticatedUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  clinicId: string | null;
  isActive: boolean;
  /** Signed in with a password somebody else knows; see `JwtAuthGuard`. */
  mustChangePassword: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

export interface JwtPayload {
  /** When the password it was opened with was set (ms); absent if never changed. */
  passwordChangedAt?: number;
  sub: string;
  email: string;
  role: UserRole;
  clinicId: string | null;
}
