import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReportsPage } from '../Reports';

const session = vi.hoisted(() => ({ role: 'clinic_owner' }));
vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'u-1', clinicId: 'c', role: session.role },
    isLoading: false,
    isAuthenticated: true,
  }),
}));

describe('ReportsPage', () => {
  it('shows the revenue reports to the owner', () => {
    session.role = 'clinic_owner';
    render(<ReportsPage />);
    expect(screen.getByText('Relatório Financeiro')).toBeInTheDocument();
    expect(screen.getByText('Relatório de Profissionais')).toBeInTheDocument();
  });

  it('leaves only the appointments report to the reception', () => {
    session.role = 'receptionist';
    render(<ReportsPage />);
    expect(screen.getByText('Relatório de Agendamentos')).toBeInTheDocument();
    expect(screen.queryByText('Relatório Financeiro')).not.toBeInTheDocument();
    expect(screen.queryByText('Relatório de Profissionais')).not.toBeInTheDocument();
  });
});
