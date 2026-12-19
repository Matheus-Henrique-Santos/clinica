import axios from 'axios';
import type { AxiosInstance } from 'axios';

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
    return Promise.reject(error);
  }
);

export default api;
