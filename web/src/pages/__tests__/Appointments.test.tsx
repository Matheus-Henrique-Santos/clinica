import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppointmentsPage } from '../Appointments';
import { appointmentsService } from '../../services/appointments.service';
import { patientsService } from '../../services/patients.service';
import { professionalsService } from '../../services/professionals.service';
import { scheduleService } from '../../services/schedule.service';
import { AppointmentStatus } from '../../types';
import { clinicDate, clinicInstant } from '../../utils/datetime';

const session = vi.hoisted(() => ({ role: 'clinic_owner', id: 'u' }));
vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: session.id, clinicId: 'clinic-1', role: session.role }, isLoading: false, isAuthenticated: true }),
}));

// The agenda shows the clinic's clock (São Paulo by default), not the test runner's.
const pad = (n: number) => String(n).padStart(2, '0');
const todayIso = clinicDate(new Date());
const at = (hours: number, minutes = 0) => clinicInstant(todayIso, `${pad(hours)}:${pad(minutes)}`);

function renderPage(url = '/appointments') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter initialEntries={[url]}>
      <QueryClientProvider client={client}>
        <AppointmentsPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  Object.assign(session, { role: 'clinic_owner', id: 'u' });
  vi.spyOn(professionalsService, 'list').mockResolvedValue([
    { id: 'pro-1', clinicId: 'clinic-1', firstName: 'Ana', lastName: 'Souza', specialty: 'Pilates', isActive: true },
  ]);
  // The agenda never loads the patient list: names come with each appointment.
  vi.spyOn(patientsService, 'page').mockRejectedValue(new Error('agenda must not page patients'));
  vi.spyOn(scheduleService, 'holidays').mockResolvedValue([
    { date: todayIso, name: 'Feriado de teste', type: 'municipal', closed: true, source: 'clinic' },
  ]);
  vi.spyOn(appointmentsService, 'list').mockResolvedValue([
    {
      id: 'a-1',
      clinicId: 'clinic-1',
      professionalId: 'pro-1',
      patientId: 'pat-1',
      patientName: 'João Araújo',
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
  describe('opened from a link', () => {
    const pro = '6f1c1d3e-2b4a-4c5d-8e9f-0a1b2c3d4e5f';
    const booked = '0d9e8f7a-6b5c-4d3e-9f2a-1b0c9d8e7f6a';

    beforeEach(() => {
      vi.mocked(professionalsService.list).mockResolvedValue([
        { id: pro, clinicId: 'clinic-1', firstName: 'Ana', lastName: 'Souza', specialty: 'Pilates', isActive: true },
      ]);
      vi.mocked(scheduleService.holidays).mockResolvedValue([]);
      vi.mocked(appointmentsService.list).mockResolvedValue([
        {
          id: booked,
          clinicId: 'clinic-1',
          professionalId: pro,
          patientId: 'pat-1',
          patientName: 'Marta Lima',
          startTime: clinicInstant('2090-01-11', '10:00'),
          endTime: clinicInstant('2090-01-11', '10:50'),
          status: AppointmentStatus.CONFIRMED,
          isActive: true,
          createdAt: new Date(),
        },
      ]);
      vi.spyOn(appointmentsService, 'availability').mockResolvedValue({ slots: [] } as never);
    });

    it('shows that day of that professional with the session standing out', async () => {
      renderPage(`/appointments?date=2090-01-11&professional=${pro}&appointment=${booked}`);

      const event = (await screen.findByText('Marta Lima')).closest('.fc-event') as HTMLElement;
      expect(event).toHaveClass('ca-event--focus');
      expect(event).toHaveAttribute('aria-current', 'true');
      expect(screen.getByRole('button', { name: 'Dia' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByLabelText('Profissional')).toHaveValue(pro);
      expect(appointmentsService.list).toHaveBeenLastCalledWith('clinic-1', {
        startDate: clinicInstant('2090-01-11', '00:00').toISOString(),
        endDate: clinicInstant('2090-01-12', '00:00').toISOString(),
        professionalId: pro,
      });
    });

    it('leaves out what is malformed or no longer in the list', async () => {
      renderPage('/appointments?date=2090-02-30&professional=6f1c1d3e-0000-4000-8000-000000000000&appointment=x');

      await waitFor(() =>
        expect(vi.mocked(appointmentsService.list).mock.calls.at(-1)?.[1]).toMatchObject({ professionalId: undefined }),
      );
      expect(screen.getByLabelText('Profissional')).toHaveValue('');
      const [, query] = vi.mocked(appointmentsService.list).mock.calls.at(-1)!;
      // Not the day of the link: the current period.
      expect(new Date(query!.startDate!).getTime()).toBeLessThanOrEqual(Date.now());
      expect(document.querySelector('.ca-event--focus')).toBeNull();
    });
  });

  it('loads the visible week with its holidays and hides cancelled bookings', async () => {
    renderPage();

    expect(await screen.findByText('João Araújo')).toBeInTheDocument();
    expect(await screen.findByText('Feriado de teste')).toBeInTheDocument();
    expect(screen.queryByText('Contato pendente')).not.toBeInTheDocument();
    expect(patientsService.page).not.toHaveBeenCalled();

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

  describe('for a professional', () => {
    beforeEach(() => {
      vi.mocked(professionalsService.list).mockResolvedValue([
        { id: 'pro-1', clinicId: 'clinic-1', userId: 'ana', firstName: 'Ana', lastName: 'Souza', specialty: 'Pilates', isActive: true },
        { id: 'pro-2', clinicId: 'clinic-1', userId: 'beto', firstName: 'Beto', lastName: 'Lima', specialty: 'RPG', isActive: true },
      ]);
    });

    it("shows a colleague's appointment without the buttons the API would refuse", async () => {
      Object.assign(session, { role: 'professional', id: 'beto' });
      renderPage();
      await userEvent.click(await screen.findByText('João Araújo'));
      const dialog = await screen.findByRole('dialog', { name: 'João Araújo' });
      expect(await within(dialog).findByText(/Só Ana Souza, a recepção ou o dono/)).toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
    });

    it('changes their own and books only for themself', async () => {
      Object.assign(session, { role: 'professional', id: 'ana' });
      vi.spyOn(scheduleService, 'appointmentTypes').mockResolvedValue([]);
      renderPage();
      await userEvent.click(await screen.findByText('João Araújo'));
      const dialog = await screen.findByRole('dialog', { name: 'João Araújo' });
      expect(await within(dialog).findByRole('button', { name: 'Editar' })).toBeInTheDocument();
      await userEvent.click(within(dialog).getByRole('button', { name: 'Fechar' }));

      await userEvent.click(screen.getByRole('button', { name: 'Novo agendamento' }));
      const form = await screen.findByRole('dialog', { name: 'Novo agendamento' });
      const choice = within(form).getByLabelText(/^Profissional/);
      await within(form).findByRole('option', { name: /Ana Souza/ });
      expect(choice).toHaveValue('pro-1');
      expect(within(form).queryByRole('option', { name: /Beto/ })).not.toBeInTheDocument();
    });
  });
});
