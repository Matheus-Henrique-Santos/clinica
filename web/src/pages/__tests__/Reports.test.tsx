import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReportsPage } from '../Reports';
import { reportsService } from '../../services/reports.service';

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

  it('labels the dates and asks for both before downloading', () => {
    session.role = 'clinic_owner';
    render(<ReportsPage />);
    expect(screen.getByLabelText('Data Inicial')).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('Data Final')).toHaveAttribute('type', 'date');
    for (const button of screen.getAllByRole('button', { name: /Excel|PDF/ })) {
      expect(button).toBeDisabled();
    }
  });

  it("shows the API's message when a download fails", async () => {
    session.role = 'clinic_owner';
    const blob = new Blob([JSON.stringify({ message: 'Nenhum agendamento encontrado para este período' })], {
      type: 'application/json',
    });
    vi.spyOn(reportsService, 'downloadAppointmentsExcel').mockRejectedValue({ response: { data: blob } });
    render(<ReportsPage />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Data Inicial'), '2026-01-01');
    await user.type(screen.getByLabelText('Data Final'), '2026-01-31');
    await user.click(screen.getAllByRole('button', { name: /Excel/ })[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Nenhum agendamento encontrado para este período');
  });
});
