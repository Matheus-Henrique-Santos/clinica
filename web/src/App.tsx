import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { LoginPage } from './pages/Login';
import { RegisterPage } from './pages/Register';
import { NotFoundPage } from './pages/NotFound';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';
import { RouteErrorBoundary } from './components/layout/RouteErrorBoundary';
import { Toaster } from './components/ui/Toaster';
import { useAuth } from './hooks/useAuth';
import { Skeleton } from './components/ui/Skeleton';

// Every signed-in screen is its own chunk: the login page stays small and
// heavy screens (the agenda's calendar, the record editor) load on demand.
const DashboardPage = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.DashboardPage })));
const AppointmentsPage = lazy(() => import('./pages/Appointments').then((m) => ({ default: m.AppointmentsPage })));
const PatientsPage = lazy(() => import('./pages/Patients').then((m) => ({ default: m.PatientsPage })));
const ProfessionalsPage = lazy(() => import('./pages/Professionals').then((m) => ({ default: m.ProfessionalsPage })));
const ReportsPage = lazy(() => import('./pages/Reports').then((m) => ({ default: m.ReportsPage })));
const EvolutionsPage = lazy(() => import('./pages/Evolutions').then((m) => ({ default: m.EvolutionsPage })));
const PatientRecordPage = lazy(() => import('./pages/PatientRecord').then((m) => ({ default: m.PatientRecordPage })));
const SettingsPage = lazy(() => import('./pages/Settings').then((m) => ({ default: m.SettingsPage })));
const ChangePasswordPage = lazy(() => import('./pages/ChangePassword').then((m) => ({ default: m.ChangePasswordPage })));
const ClinicSetupPage = lazy(() => import('./pages/ClinicSetup').then((m) => ({ default: m.ClinicSetupPage })));

function PageFallback() {
  return <Skeleton className="h-[70vh] w-full rounded-card" aria-label="Carregando" />;
}

// A refusal (403) or a missing entry (404) answers the same on a second try;
// a retried 403 of a closed clinic would only reload the user again.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failures, error) => {
        const status = (error as { response?: { status?: number } }).response?.status;
        return status !== 403 && status !== 404 && failures < 3;
      },
    },
  },
});

function PageBoundary({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return (
    <RouteErrorBoundary resetKey={pathname}>
      <Suspense fallback={<PageFallback />}>{children}</Suspense>
    </RouteErrorBoundary>
  );
}

function AppLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user } = useAuth();

  // With a handed out password every menu item would lead back to the same screen.
  return isAuthenticated && !user?.mustChangePassword ? (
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
          <PageBoundary>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route
              path="/password"
              element={
                <ProtectedRoute requireClinic={false} allowTemporaryPassword>
                  <ChangePasswordPage />
                </ProtectedRoute>
              }
            />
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
                  <AppointmentsPage />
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
              path="/patients/:patientId/record"
              element={
                <ProtectedRoute>
                  <PatientRecordPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/evolutions"
              element={
                <ProtectedRoute>
                  <EvolutionsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          </PageBoundary>
        </AppLayout>
      </BrowserRouter>
      <Toaster />
    </QueryClientProvider>
  );
}

export default App;
