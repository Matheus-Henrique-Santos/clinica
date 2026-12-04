import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppointmentsPage } from '../Appointments';
import { appointmentsService } from '../../services/appointments.service';
import { patientsService } from '../../services/patients.service';
import { professionalsService } from '../../services/professionals.service';
import { scheduleService } from '../../services/schedule.service';
import { AppointmentStatus } from '../../types';

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u', clinicId: 'clinic-1' }, isLoading: false, isAuthenticated: true }),
}));

const today = new Date();
const at = (hours: number, minutes = 0) =>
  new Date(today.getFullYear(), today.getMonth(), today.getDate(), hours, minutes);
const pad = (n: number) => String(n).padStart(2, '0');
const todayIso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AppointmentsPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.spyOn(professionalsService, 'list').mockResolvedValue([
    { id: 'pro-1', clinicId: 'clinic-1', firstName: 'Ana', lastName: 'Souza', specialty: 'Pilates', isActive: true },
  ]);
  vi.spyOn(patientsService, 'list').mockResolvedValue([
    { id: 'pat-1', clinicId: 'clinic-1', firstName: 'João', lastName: 'Araújo', isActive: true },
  ]);
  vi.spyOn(scheduleService, 'holidays').mockResolvedValue([
    { date: todayIso, name: 'Feriado de teste', type: 'municipal', closed: true, source: 'clinic' },
  ]);
  vi.spyOn(appointmentsService, 'list').mockResolvedValue([
    {
      id: 'a-1',
      clinicId: 'clinic-1',
      professionalId: 'pro-1',
      patientId: 'pat-1',
      startTime: at(9),
      endTime: at(9, 50),
      status: AppointmentStatus.CONFIRMED,
      isActive: true,
      createdAt: new Date(),
    },
    {
      id: 'a-2',
      clinicId: 'clinic-1',
      professionalId: 'pro-1',
      startTime: at(10),
      endTime: at(10, 50),
      status: AppointmentStatus.CANCELLED,
      isActive: true,
      createdAt: new Date(),
    },
  ]);
});

describe('AppointmentsPage', () => {
  it('loads the visible week with its holidays and hides cancelled bookings', async () => {
    renderPage();

    expect(await screen.findByText('João Araújo')).toBeInTheDocument();
    expect(await screen.findByText('Feriado de teste')).toBeInTheDocument();
    expect(screen.queryByText('Contato pendente')).not.toBeInTheDocument();

    const [, query] = vi.mocked(appointmentsService.list).mock.calls[0];
    const days = (new Date(query!.endDate!).getTime() - new Date(query!.startDate!).getTime()) / 86_400_000;
    expect(Math.round(days)).toBe(7);

    await userEvent.click(screen.getByLabelText('Mostrar cancelados'));
    expect(await screen.findByText('Contato pendente')).toBeInTheDocument();
  });

  it('opens the details of an appointment on click', async () => {
    renderPage();
    await userEvent.click(await screen.findByText('João Araújo'));
    const dialog = await screen.findByRole('dialog', { name: 'João Araújo' });
    expect(within(dialog).getByText('Confirmado')).toBeInTheDocument();
  });

  it('lets keyboard users reach and open an appointment', async () => {
    renderPage();
    const event = (await screen.findByText('João Araújo')).closest('.fc-event') as HTMLElement;
    expect(event).toHaveAttribute('tabindex', '0');
    event.focus();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'João Araújo' })).toBeInTheDocument();
  });

  it('switches views and filters by professional', async () => {
    renderPage();
    await screen.findByText('João Araújo');

    await userEvent.click(screen.getByRole('button', { name: 'Mês' }));
    expect(screen.getByRole('button', { name: 'Mês' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.selectOptions(screen.getByLabelText('Profissional'), 'pro-1');
    expect(appointmentsService.list).toHaveBeenLastCalledWith('clinic-1', expect.objectContaining({ professionalId: 'pro-1' }));
  });
});
