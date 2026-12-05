import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import type { UserRole } from '../../types';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireClinic?: boolean;
  /** Role check for the page; users who fail it go back to the dashboard. */
  allow?: (role?: UserRole) => boolean;
}

export function ProtectedRoute({ children, requireClinic = true, allow }: ProtectedRouteProps) {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <p className="text-fg-muted">Carregando...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (requireClinic && !user?.clinicId) {
    return <Navigate to="/clinic/setup" replace />;
  }

  if (allow && !allow(user?.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}
