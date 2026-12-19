import { Navigate } from 'react-router-dom';
import { Settings } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { AppointmentTypesSection } from '../components/settings/AppointmentTypesSection';
import { ClinicSection } from '../components/settings/ClinicSection';
import { HolidaysSection } from '../components/settings/HolidaysSection';
import { ReceptionSection } from '../components/settings/ReceptionSection';
import { useAuth } from '../hooks/useAuth';
import { UserRole } from '../types';

/** Clinic settings. The API refuses these routes to everyone but the owner. */
export function SettingsPage() {
  const { user } = useAuth();
  if (user?.role !== UserRole.CLINIC_OWNER) return <Navigate to="/dashboard" replace />;

  return (
    <div>
      <PageHeader title="Configurações" icon={Settings} />
      <div className="space-y-6">
        <ClinicSection clinicId={user.clinicId ?? ''} />
        <ReceptionSection clinicId={user.clinicId ?? ''} />
        <AppointmentTypesSection clinicId={user.clinicId ?? ''} />
        <HolidaysSection clinicId={user.clinicId ?? ''} />
      </div>
    </div>
  );
}
