import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireClinic?: boolean;
  /** The screen that changes the password, the only one open with a handed out one. */
  allowTemporaryPassword?: boolean;
}

export function ProtectedRoute({ children, requireClinic = true, allowTemporaryPassword = false }: ProtectedRouteProps) {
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

  if (user?.mustChangePassword && !allowTemporaryPassword) {
    return <Navigate to="/password" replace />;
  }

  if (requireClinic && !user?.clinicId) {
    return <Navigate to="/clinic/setup" replace />;
  }

  return <>{children}</>;
}
