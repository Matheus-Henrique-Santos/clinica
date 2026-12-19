import { useEffect, useCallback } from 'react';
import { useAuthStore } from '../store/authStore';
import type { User } from '../types';
import { authService } from '../services/auth.service';

export function useAuth() {
  const { user, isLoading, isAuthenticated, setUser, setIsLoading, logout } = useAuthStore();

  const refreshUser = useCallback(async (): Promise<User | null> => {
    const token = localStorage.getItem('access_token');
    // Signed in again or changed the password meanwhile, maybe in another tab: this answer is
    // about the old session, so ask about the current one.
    const isStale = () => {
      const current = localStorage.getItem('access_token');
      return !!current && current !== token;
    };
    try {
      const profile = await authService.getProfile();
      if (isStale()) return await refreshUser();
      setUser(profile);
      return profile;
    } catch {
      if (isStale()) return refreshUser();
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
