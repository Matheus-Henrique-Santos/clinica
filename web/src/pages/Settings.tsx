import { Navigate } from 'react-router-dom';
import { Settings } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { AppointmentTypesSection } from '../components/settings/AppointmentTypesSection';
import { ClinicSection } from '../components/settings/ClinicSection';
import { CloseClinicSection } from '../components/settings/CloseClinicSection';
import { HolidaysSection } from '../components/settings/HolidaysSection';
import { ReceptionSection } from '../components/settings/ReceptionSection';
import { useAuth } from '../hooks/useAuth';
import { UserRole } from '../types';

/**
 * Clinic settings. As in the API, reception keeps the appointment types and the closed days;
 * the data of the clinic and the logins are for the owner.
 */
export function SettingsPage() {
  const { user } = useAuth();
  const isOwner = user?.role === UserRole.CLINIC_OWNER;
  if (!isOwner && user?.role !== UserRole.RECEPTIONIST) return <Navigate to="/dashboard" replace />;

  return (
    <div>
      <PageHeader title="Configurações" icon={Settings} />
      <div className="space-y-6">
        {isOwner && <ClinicSection clinicId={user.clinicId ?? ''} />}
        {isOwner && <ReceptionSection clinicId={user.clinicId ?? ''} />}
        <AppointmentTypesSection clinicId={user.clinicId ?? ''} />
        <HolidaysSection clinicId={user.clinicId ?? ''} />
        {isOwner && <CloseClinicSection clinicId={user.clinicId ?? ''} />}
      </div>
    </div>
  );
}
