import { useEffect, useCallback } from 'react';
import { useAuthStore } from '../store/authStore';
import { authService } from '../services/auth.service';

export function useAuth() {
  const { user, isLoading, isAuthenticated, setUser, setIsLoading, logout } = useAuthStore();

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('access_token');
    // Signed in again or changed the password meanwhile: this answer is about the old session.
    const isStale = () => {
      const current = localStorage.getItem('access_token');
      return !!current && current !== token;
    };
    try {
      const profile = await authService.getProfile();
      if (isStale()) return null;
      setUser(profile);
      return profile;
    } catch {
      if (isStale()) return null;
      logout();
      return null;
    }
  }, [setUser, logout]);

  useEffect(() => {
    const token = localStorage.getItem('access_token');
    if (token) {
      refreshUser();
    } else {
      setIsLoading(false);
    }
  }, [refreshUser, setIsLoading]);

  return { user, isLoading, isAuthenticated, logout, refreshUser };
}
