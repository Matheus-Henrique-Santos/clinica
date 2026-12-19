import api from './api';
import type { AuthResponse, User, UserRole } from '../types';
import { setClinicTimeZone } from '../utils/datetime';

interface RegisterPayload {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  role?: UserRole;
}

interface LoginPayload {
  /** Username or e-mail. */
  login: string;
  password: string;
}

export const authService = {
  async register(payload: RegisterPayload): Promise<AuthResponse> {
    const response = await api.post<AuthResponse>('/auth/register', payload);
    return response.data;
  },

  /** Also sets the clinic's time zone, before the first screen shows a date. */
  async login(payload: LoginPayload): Promise<AuthResponse> {
    const response = await api.post<AuthResponse>('/auth/login', payload);
    setClinicTimeZone(response.data.timeZone);
    return response.data;
  },

  /** The signed-in user; also sets the clinic's time zone every date on screen uses. */
  async getProfile(): Promise<User> {
    const response = await api.get<{ user: User; timeZone?: string }>('/auth/profile');
    setClinicTimeZone(response.data.timeZone);
    return response.data.user;
  },

  /** Ends the other sessions; this one goes on with the token of the answer. */
  async changePassword(currentPassword: string, newPassword: string): Promise<AuthResponse> {
    const response = await api.post<AuthResponse>('/auth/password', { currentPassword, newPassword });
    return response.data;
  },

  logout(): void {
    localStorage.removeItem('access_token');
  },
};
