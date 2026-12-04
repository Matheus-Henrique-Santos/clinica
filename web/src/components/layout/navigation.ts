import { UserRole } from '../../types';
import { BarChart3, CalendarDays, ClipboardList, LayoutDashboard, Stethoscope, Users, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Restricts the entry to these roles (admin always sees it). */
  roles?: readonly UserRole[];
}

/** Health records are not shown to reception or patients. */
export const CHART_ROLES: readonly UserRole[] = [UserRole.CLINIC_OWNER, UserRole.PROFESSIONAL];

export function canSeeChart(role?: UserRole): boolean {
  return role === UserRole.ADMIN || (!!role && CHART_ROLES.includes(role));
}

export function canSeeNavItem(item: NavItem, role?: UserRole): boolean {
  return !item.roles || role === UserRole.ADMIN || (!!role && item.roles.includes(role));
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/dashboard', label: 'Painel', icon: LayoutDashboard },
  { to: '/appointments', label: 'Agenda', icon: CalendarDays },
  { to: '/patients', label: 'Pacientes', icon: Users },
  { to: '/evolutions', label: 'Prontuários', icon: ClipboardList, roles: CHART_ROLES },
  { to: '/professionals', label: 'Profissionais', icon: Stethoscope },
  { to: '/reports', label: 'Relatórios', icon: BarChart3 },
];
