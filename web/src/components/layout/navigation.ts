import { BarChart3, CalendarDays, ClipboardList, LayoutDashboard, Stethoscope, Users, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/dashboard', label: 'Painel', icon: LayoutDashboard },
  { to: '/appointments', label: 'Agenda', icon: CalendarDays },
  { to: '/patients', label: 'Pacientes', icon: Users },
  { to: '/evolutions', label: 'Prontuários', icon: ClipboardList },
  { to: '/professionals', label: 'Profissionais', icon: Stethoscope },
  { to: '/reports', label: 'Relatórios', icon: BarChart3 },
];
