import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SettingsPage } from '../Settings';
import { ProfessionalsPage } from '../Professionals';
import { professionalsService } from '../../services/professionals.service';
import { clinicsService } from '../../services/clinics.service';
import { scheduleService } from '../../services/schedule.service';
import { receptionistsService } from '../../services/receptionists.service';
import type { Professional } from '../../types';

const session = vi.hoisted(() => ({ role: 'clinic_owner' }));
vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u-1', clinicId: 'c', role: session.role }, isLoading: false, isAuthenticated: true }),
}));

const renderAt = (path: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/professionals" element={<ProfessionalsPage />} />
          <Route path="/dashboard" element={<p>Painel</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('what only the clinic owner may change', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(receptionistsService, 'list').mockResolvedValue([]);
    vi.spyOn(scheduleService, 'appointmentTypes').mockResolvedValue([]);
    vi.spyOn(scheduleService, 'clinicHolidays').mockResolvedValue([]);
    vi.spyOn(clinicsService, 'getById').mockRejectedValue(new Error('not needed here'));
    vi.spyOn(professionalsService, 'list').mockResolvedValue([
      { id: 'p', clinicId: 'c', firstName: 'Paula', lastName: 'Lima', specialty: 'Pilates', isActive: true } as Professional,
    ]);
  });

  it('opens the settings to the owner', async () => {
    session.role = 'clinic_owner';
    renderAt('/settings');
    expect(screen.getByRole('heading', { level: 1, name: 'Configurações' })).toBeInTheDocument();
    expect(await screen.findByText('Ninguém na recepção ainda')).toBeInTheDocument();
  });

  it('leaves the reception with the appointment types and the closed days', async () => {
    session.role = 'receptionist';
    renderAt('/settings');
    expect(await screen.findByText('Nenhum dia fechado cadastrado')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Tipos de atendimento',
      'Feriados locais e dias fechados',
    ]);
    // What the API would refuse is not even asked for.
    expect(receptionistsService.list).not.toHaveBeenCalled();
    expect(clinicsService.getById).not.toHaveBeenCalled();
  });

  it('takes the professional back to the dashboard', () => {
    session.role = 'professional';
    renderAt('/settings');
    expect(screen.getByText('Painel')).toBeInTheDocument();
    expect(receptionistsService.list).not.toHaveBeenCalled();
  });

  it('shows the team to the reception without the buttons the API would refuse', async () => {
    session.role = 'receptionist';
    const { unmount } = renderAt('/professionals');
    expect(await screen.findByText('Paula Lima')).toBeInTheDocument();
    // Reception manages the absences, and only that.
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Ausências de Paula Lima']);
    unmount();

    session.role = 'clinic_owner';
    renderAt('/professionals');
    expect(await screen.findByRole('button', { name: 'Excluir Paula Lima' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Novo Profissional' })).toBeInTheDocument();
  });

  it.each([
    ['clinic_owner', 'Paula Lima', true],
    ['receptionist', 'Paula Lima', true],
    ['professional', 'Própria Lima', true],
    ['professional', 'Paula Lima', false],
  ])('lets the %s change the absences of %s: %s', async (role, name, allowed) => {
    session.role = role;
    vi.mocked(professionalsService.list).mockResolvedValue([
      { id: 'p', userId: 'u-2', clinicId: 'c', firstName: 'Paula', lastName: 'Lima', specialty: 'Pilates', isActive: true } as Professional,
      { id: 'o', userId: 'u-1', clinicId: 'c', firstName: 'Própria', lastName: 'Lima', specialty: 'Pilates', isActive: true } as Professional,
    ]);
    vi.spyOn(scheduleService, 'timeOff').mockResolvedValue([]);
    renderAt('/professionals');
    await userEvent.click(await screen.findByRole('button', { name: `Ausências de ${name}` }));
    expect(await screen.findByText('Nenhuma ausência marcada')).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: 'Nova ausência' })).toHaveLength(allowed ? 1 : 0);
  });
});
