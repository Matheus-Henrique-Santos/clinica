import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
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

  it.each(['receptionist', 'professional'])('takes the %s back to the dashboard', (role) => {
    session.role = role;
    renderAt('/settings');
    expect(screen.getByText('Painel')).toBeInTheDocument();
    expect(receptionistsService.list).not.toHaveBeenCalled();
  });

  it('shows the team to the reception without the buttons the API would refuse', async () => {
    session.role = 'receptionist';
    const { unmount } = renderAt('/professionals');
    expect(await screen.findByText('Paula Lima')).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toEqual([]);
    unmount();

    session.role = 'clinic_owner';
    renderAt('/professionals');
    expect(await screen.findByRole('button', { name: 'Excluir profissional' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Novo Profissional' })).toBeInTheDocument();
  });
});
