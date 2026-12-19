import { UserRole } from '../../types';
import { BarChart3, CalendarDays, ClipboardList, LayoutDashboard, Settings, Stethoscope, Users, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Roles that see the item; all when omitted. */
  roles?: readonly UserRole[];
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/dashboard', label: 'Painel', icon: LayoutDashboard },
  { to: '/appointments', label: 'Agenda', icon: CalendarDays },
  { to: '/patients', label: 'Pacientes', icon: Users },
  // Health data: hidden from reception, like in the API.
  {
    to: '/evolutions',
    label: 'Prontuários',
    icon: ClipboardList,
    roles: [UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL],
  },
  { to: '/professionals', label: 'Profissionais', icon: Stethoscope },
  { to: '/reports', label: 'Relatórios', icon: BarChart3 },
  { to: '/settings', label: 'Configurações', icon: Settings, roles: [UserRole.CLINIC_OWNER, UserRole.RECEPTIONIST] },
];
