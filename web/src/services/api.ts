import axios from 'axios';
import type { AxiosInstance } from 'axios';
import { useAuthStore } from '../store/authStore';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8040';

const api: AxiosInstance = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    // A 401 from the sign-in form is a wrong password, not an expired
    // session: let the form show it instead of reloading the page.
    const isSignIn = /\/auth\/(login|register)$/.test(error.config?.url ?? '');
    // Nor does a late answer to the previous token end the session of the new one.
    const token = localStorage.getItem('access_token');
    const isStale = !!token && error.config?.headers?.Authorization !== `Bearer ${token}`;
    if (error.response?.status === 401 && !isSignIn && !isStale) {
      localStorage.removeItem('access_token');
      window.location.href = '/login';
    }
    // The clinic was closed (or the owner took this account out of the team)
    // after the screen was opened: reload who is signed in, so that the app
    // leaves for the screen that says why instead of showing a generic error.
    if (error.response?.status === 403 && error.response?.data?.code === 'no_clinic' && !!token && !isStale) {
      void reloadUser();
    }
    return Promise.reject(error);
  }
);

let reloading: Promise<void> | null = null;

/**
 * One reload for the many requests a page refused at once. The answer is about
 * the session that asked: signed out, or signed in again (maybe as someone
 * else, in another tab) meanwhile, it is dropped.
 */
export function reloadUser(): Promise<void> {
  const token = localStorage.getItem('access_token');
  reloading ??= import('./auth.service')
    .then(({ authService }) => authService.getProfile())
    .then((user) => {
      const { user: current, setUser } = useAuthStore.getState();
      if (!current || current.id !== user.id || localStorage.getItem('access_token') !== token) return;
      setUser(user);
    })
    .catch(() => {})
    .finally(() => {
      reloading = null;
    });
  return reloading;
}

export default api;
