import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DashboardPage } from '../Dashboard';
import { dashboardService, type DayDashboard } from '../../services/dashboard.service';
import { AppointmentStatus } from '../../types';
import { expectNoAxeViolations } from '../../test/axe';

const session = vi.hoisted(() => ({
  user: { id: 'u-1', firstName: 'Dona', clinicId: 'c', role: 'clinic_owner' } as Record<string, unknown>,
}));
vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: session.user, isLoading: false, isAuthenticated: true }),
}));

const day: DayDashboard = {
  date: '2027-03-02',
  timeZone: 'America/Sao_Paulo',
  scope: 'clinic',
  holiday: null,
  totals: { scheduled: 4, pending: 1, confirmed: 3, completed: 0, noShow: 0, cancelled: 1 },
  agenda: [
    {
      id: 'a1',
      startTime: '2027-03-02T11:00:00Z',
      endTime: '2027-03-02T11:50:00Z',
      status: AppointmentStatus.CONFIRMED,
      patientId: 'p1',
      patientName: 'Carla Paciente',
      professionalId: 'pro-ana',
      professionalName: 'Ana Fisio',
      seriesId: 'series-1',
    },
    {
      id: 'a2',
      startTime: '2027-03-03T00:00:00Z',
      endTime: '2027-03-03T00:50:00Z',
      status: AppointmentStatus.PENDING,
      patientId: null,
      patientName: null,
      professionalId: 'pro-beto',
      professionalName: 'Beto Fisio',
      seriesId: null,
    },
  ],
  week: Array.from({ length: 7 }, (_, i) => ({ date: `2027-03-0${i + 2}`, count: i === 0 ? 4 : i })),
  attendance: { attended: 3, missed: 1, noShowRate: 0.25, windowDays: 30 },
  pendingRecords: {
    total: 2,
    windowDays: 14,
    items: [
      {
        appointmentId: 'old-1',
        patientId: 'p2',
        patientName: 'Davi Paciente',
        professionalName: 'Ana Fisio',
        startTime: '2027-02-23T12:00:00Z',
        hasDraft: true,
      },
      {
        appointmentId: 'old-2',
        patientId: 'p1',
        patientName: 'Carla Paciente',
        professionalName: 'Ana Fisio',
        startTime: '2027-02-23T11:00:00Z',
        hasDraft: false,
      },
    ],
  },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DashboardPage', () => {
  beforeEach(() => {
    session.user = { id: 'u-1', firstName: 'Dona', clinicId: 'c', role: 'clinic_owner' };
  });

  it('shows the totals, the agenda on the clinic clock and the pending records', async () => {
    const spy = vi.spyOn(dashboardService, 'day').mockResolvedValue(day);
    renderPage();

    const agenda = await screen.findByRole('list', { name: 'Atendimentos do dia' });
    expect(spy).toHaveBeenCalledWith('c', undefined);
    expect(screen.getByText('terça-feira, 2 de março · toda a clínica')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
    expect(screen.getByText('1 de 4 sessões')).toBeInTheDocument();

    const rows = within(agenda).getAllByRole('listitem');
    expect(within(rows[0]).getByText('08:00')).toBeInTheDocument();
    expect(within(rows[0]).getByText('Ana Fisio · Pacote de sessões')).toBeInTheDocument();
    // 00:00 UTC on the 3rd is 21:00 on the 2nd in São Paulo.
    expect(within(rows[1]).getByText('21:00')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Horário sem paciente')).toBeInTheDocument();

    const pending = screen.getByRole('link', { name: /Davi Paciente/ });
    expect(pending).toHaveAttribute('href', '/patients/p2/record?appointment=old-1');
    expect(within(pending).getByText('Rascunho')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Carla Paciente/ })).toHaveTextContent('Sem registro');

    await expectNoAxeViolations();
  });

  it('moves between days and through the week strip', async () => {
    const spy = vi.spyOn(dashboardService, 'day').mockImplementation(async (_clinic, date) => ({
      ...day,
      date: date ?? day.date,
    }));
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Próximo dia' }));
    expect(spy).toHaveBeenLastCalledWith('c', '2027-03-03');

    await user.click(screen.getByRole('button', { name: /^\d+ atendimentos?, sex 5$/ }));
    expect(spy).toHaveBeenLastCalledWith('c', '2027-03-05');
    expect(await screen.findByRole('button', { name: /^\d+ atendimentos?, sex 5$/, pressed: true })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Dia anterior' }));
    expect(spy).toHaveBeenLastCalledWith('c', '2027-03-04');
  });

  it('warns about holidays and leaves the pending list out for reception', async () => {
    session.user = { id: 'u-2', firstName: 'Rita', clinicId: 'c', role: 'receptionist' };
    vi.spyOn(dashboardService, 'day').mockResolvedValue({
      ...day,
      agenda: [],
      holiday: { name: 'Tiradentes', closed: true },
      pendingRecords: null,
    });
    renderPage();

    expect(await screen.findByRole('status')).toHaveTextContent('Tiradentes — clínica fechada');
    expect(screen.getByText('Clínica fechada neste dia')).toBeInTheDocument();
    expect(screen.queryByText('Evoluções pendentes')).not.toBeInTheDocument();
  });

  it('offers a retry when the summary fails to load', async () => {
    const spy = vi.spyOn(dashboardService, 'day').mockRejectedValueOnce(new Error('offline')).mockResolvedValue(day);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('list', { name: 'Atendimentos do dia' })).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('does not query the clinic summary for patients', async () => {
    session.user = { id: 'u-3', firstName: 'Paula', clinicId: 'c', role: 'patient' };
    const spy = vi.spyOn(dashboardService, 'day');
    renderPage();

    expect(screen.getByRole('link', { name: 'Acessar' })).toHaveAttribute('href', '/evolutions');
    expect(spy).not.toHaveBeenCalled();
  });
});
