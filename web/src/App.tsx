import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { LoginPage } from './pages/Login';
import { RegisterPage } from './pages/Register';
import { DashboardPage } from './pages/Dashboard';
import { PatientsPage } from './pages/Patients';
import { PatientRecordPage } from './pages/PatientRecord';
import { ProfessionalsPage } from './pages/Professionals';
import { ReportsPage } from './pages/Reports';
import { EvolutionsPage } from './pages/Evolutions';
import { ClinicSetupPage } from './pages/ClinicSetup';
import { NotFoundPage } from './pages/NotFound';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { canSeeChart } from './components/layout/navigation';
import { AppShell } from './components/layout/AppShell';
import { Toaster } from './components/ui/Toaster';
import { useAuth } from './hooks/useAuth';
import { Skeleton } from './components/ui/Skeleton';

// The agenda ships the calendar library; load it only when it is opened.
const AppointmentsPage = lazy(() =>
  import('./pages/Appointments').then((module) => ({ default: module.AppointmentsPage })),
);

const queryClient = new QueryClient();

function AppLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();

  return isAuthenticated ? (
    <AppShell>{children}</AppShell>
  ) : (
    <>{children}</>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppLayout>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route
              path="/clinic/setup"
              element={
                <ProtectedRoute requireClinic={false}>
                  <ClinicSetupPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/appointments"
              element={
                <ProtectedRoute>
                  <Suspense fallback={<Skeleton className="h-[70vh] w-full rounded-card" aria-label="Carregando agenda" />}>
                    <AppointmentsPage />
                  </Suspense>
                </ProtectedRoute>
              }
            />
            <Route
              path="/patients"
              element={
                <ProtectedRoute>
                  <PatientsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/professionals"
              element={
                <ProtectedRoute>
                  <ProfessionalsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/reports"
              element={
                <ProtectedRoute>
                  <ReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/evolutions"
              element={
                <ProtectedRoute allow={canSeeChart}>
                  <EvolutionsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/patients/:patientId/record"
              element={
                <ProtectedRoute allow={canSeeChart}>
                  <PatientRecordPage />
                </ProtectedRoute>
              }
            />
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </AppLayout>
      </BrowserRouter>
      <Toaster />
    </QueryClientProvider>
  );
}

export default App;
