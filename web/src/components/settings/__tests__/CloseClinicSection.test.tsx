import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CloseClinicSection } from '../CloseClinicSection';
import { sameClinicName } from '../closeClinicModel';
import { clinicsService } from '../../../services/clinics.service';
import { Toaster } from '../../ui/Toaster';
import { expectNoAxeViolations } from '../../../test/axe';
import type { Clinic } from '../../../types';

const refreshUser = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ id: 'u-1' }));
vi.mock('../../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: session.id, clinicId: 'c', role: 'clinic_owner' }, refreshUser }),
}));

const clinic = { id: 'c', name: 'Clínica Movimento', ownerUserId: 'u-1' } as Clinic;

async function renderSection() {
  vi.spyOn(clinicsService, 'getById').mockResolvedValue(clinic);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/settings']}>
        <Routes>
          <Route path="/settings" element={<CloseClinicSection clinicId="c" />} />
          <Route path="/clinic/setup" element={<p>Tela sem clínica</p>} />
        </Routes>
      </MemoryRouter>
      <Toaster />
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Encerrar clínica…' }));
  return { user, dialog: screen.getByRole('dialog', { name: 'Encerrar a clínica?' }) };
}

describe('CloseClinicSection', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    refreshUser.mockReset();
    session.id = 'u-1';
  });

  it('explains what happens before asking', async () => {
    vi.spyOn(clinicsService, 'getById').mockResolvedValue(clinic);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <CloseClinicSection clinicId="c" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const section = await screen.findByRole('region', { name: 'Encerrar clínica' });
    expect(within(section).getByText(/perde o acesso na hora/)).toBeInTheDocument();
    expect(within(section).getByText(/ficam guardados pelo prazo que a lei exige/)).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'Relatórios' })).toHaveAttribute('href', '/reports');
    expect(within(section).getByRole('link', { name: 'agenda' })).toHaveAttribute('href', '/appointments');
    await expectNoAxeViolations();
  });

  it('is not shown to another owner of the clinic', async () => {
    session.id = 'u-2';
    vi.spyOn(clinicsService, 'getById').mockResolvedValue(clinic);
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <CloseClinicSection clinicId="c" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await vi.waitFor(() => expect(clinicsService.getById).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('only lets the button go once the name is typed', async () => {
    const { user, dialog } = await renderSection();
    const confirm = within(dialog).getByRole('button', { name: 'Encerrar clínica' });
    expect(confirm).toBeDisabled();
    expect(within(dialog).getByText('Digite Clínica Movimento para confirmar.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Nome da clínica/), 'Clínica Moviment');
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/^Nome da clínica/), 'o');
    expect(confirm).toBeEnabled();
    await expectNoAxeViolations();
  });

  it("keeps the dialog open with the API's reason", async () => {
    const close = vi.spyOn(clinicsService, 'close').mockRejectedValue({
      response: { status: 409, data: { message: 'A clínica tem 2 consultas marcadas. Cancele antes de fechar.' } },
    });
    const { user, dialog } = await renderSection();
    await user.type(within(dialog).getByLabelText(/^Nome da clínica/), 'clínica movimento');
    await user.click(within(dialog).getByRole('button', { name: 'Encerrar clínica' }));
    expect(within(dialog).getByText('Informe sua senha')).toBeInTheDocument();
    expect(close).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText(/^Sua senha/), 'senha');
    await user.click(within(dialog).getByRole('button', { name: 'Encerrar clínica' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('A clínica tem 2 consultas marcadas');
    expect(close).toHaveBeenCalledWith('c', { name: 'clínica movimento', password: 'senha' });
    expect(refreshUser).not.toHaveBeenCalled();
  });

  it('closes it and leads to the screen without a clinic', async () => {
    vi.spyOn(clinicsService, 'close').mockResolvedValue({ ...clinic, isActive: false });
    const { user, dialog } = await renderSection();
    await user.type(within(dialog).getByLabelText(/^Nome da clínica/), 'Clínica Movimento');
    await user.type(within(dialog).getByLabelText(/^Sua senha/), 'senha');
    await user.click(within(dialog).getByRole('button', { name: 'Encerrar clínica' }));
    expect(await screen.findByText('Tela sem clínica')).toBeInTheDocument();
    expect(refreshUser).toHaveBeenCalled();
    expect(await screen.findByText('Você pode reabri-la em até 30 dias.')).toBeInTheDocument();
  });

  it('compares the name as the API does', () => {
    expect(sameClinicName('  clínica   MOVIMENTO ', 'Clínica Movimento')).toBe(true);
    expect(sameClinicName('Clinica Movimento', 'Clínica Movimento')).toBe(false);
  });
});
