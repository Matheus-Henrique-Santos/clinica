import { useEffect, useCallback } from 'react';
import { useAuthStore } from '../store/authStore';
import { authService } from '../services/auth.service';

export function useAuth() {
  const { user, isLoading, isAuthenticated, setUser, setIsLoading, logout } = useAuthStore();

  const refreshUser = useCallback(async () => {
    try {
      const profile = await authService.getProfile();
      setUser(profile);
      return profile;
    } catch (error) {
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
