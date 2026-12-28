import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClinicSetupPage } from '../ClinicSetup';
import { clinicsService, type ClosedClinicNotice } from '../../services/clinics.service';
import { Toaster } from '../../components/ui/Toaster';
import { expectNoAxeViolations } from '../../test/axe';
import { setClinicTimeZone } from '../../utils/datetime';
import type { Clinic } from '../../types';

const refreshUser = vi.hoisted(() => vi.fn());
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ refreshUser }) }));

const notice = (canReopen: boolean): ClosedClinicNotice => ({
  id: 'c-1',
  name: 'Clínica Movimento',
  closedAt: '2026-12-28T15:00:00Z',
  reopenUntil: '2027-01-27T15:00:00Z',
  canReopen,
});

function renderPage(notices: ClosedClinicNotice[]) {
  vi.spyOn(clinicsService, 'closed').mockResolvedValue(notices);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/clinic/setup']}>
        <Routes>
          <Route path="/clinic/setup" element={<ClinicSetupPage />} />
          <Route path="/dashboard" element={<p>Painel</p>} />
        </Routes>
      </MemoryRouter>
      <Toaster />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe('ClinicSetupPage after a clinic closed', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    refreshUser.mockReset();
    setClinicTimeZone('America/Sao_Paulo');
  });

  it('tells the team why they are out, with no way to reopen it', async () => {
    renderPage([notice(false)]);
    expect(await screen.findByText(/foi encerrada por quem a administra em 28\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByText(/até 27\/01\/2027, o acesso volta sozinho/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reabrir/ })).not.toBeInTheDocument();
    await expectNoAxeViolations();
  });

  it('lets the owner reopen it and says who came back', async () => {
    const reopen = vi
      .spyOn(clinicsService, 'reopen')
      .mockResolvedValue({ clinic: { id: 'c-1' } as Clinic, restored: 2, notRestored: 1 });
    const user = renderPage([notice(true)]);
    expect(await screen.findByText(/Você encerrou a/)).toBeInTheDocument();
    await expectNoAxeViolations();
    await user.click(screen.getByRole('button', { name: 'Reabrir Clínica Movimento' }));
    expect(await screen.findByText('Painel')).toBeInTheDocument();
    expect(reopen).toHaveBeenCalledWith('c-1');
    expect(refreshUser).toHaveBeenCalled();
    expect(
      await screen.findByText(
        '2 pessoas da equipe voltaram com o mesmo acesso. 1 pessoa está em outra clínica e ficou de fora.',
      ),
    ).toBeInTheDocument();
  });

  it("stays with the API's reason when it cannot reopen", async () => {
    vi.spyOn(clinicsService, 'reopen').mockRejectedValue({
      response: { status: 409, data: { message: 'Sua conta já está vinculada a uma clínica' } },
    });
    const user = renderPage([notice(true)]);
    await user.click(await screen.findByRole('button', { name: 'Reabrir Clínica Movimento' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sua conta já está vinculada a uma clínica');
    expect(screen.getByRole('button', { name: 'Reabrir Clínica Movimento' })).toBeEnabled();
  });

  it('shows only the form to someone who never had a clinic', async () => {
    renderPage([]);
    expect(await screen.findByText('Crie sua clínica')).toBeInTheDocument();
    await vi.waitFor(() => expect(clinicsService.closed).toHaveBeenCalled());
    expect(screen.queryByRole('region', { name: 'Clínicas encerradas' })).not.toBeInTheDocument();
  });
});
