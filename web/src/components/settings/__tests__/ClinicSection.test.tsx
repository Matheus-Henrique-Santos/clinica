import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClinicSection } from '../ClinicSection';
import { clinicsService } from '../../../services/clinics.service';
import { Toaster } from '../../ui/Toaster';
import type { Clinic } from '../../../types';
import { expectNoAxeViolations } from '../../../test/axe';

const refreshUser = vi.hoisted(() => vi.fn());
vi.mock('../../../hooks/useAuth', () => ({ useAuth: () => ({ refreshUser }) }));

const clinic = {
  id: 'c',
  name: 'Clínica Vida',
  email: 'contato@example.test',
  phone: null,
  address: null,
  timeZone: 'America/Sao_Paulo',
  observesOptionalHolidays: true,
} as Clinic;

async function renderSection(data: Clinic = clinic) {
  vi.spyOn(clinicsService, 'getById').mockResolvedValue(data);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ClinicSection clinicId="c" />
      <Toaster />
    </QueryClientProvider>,
  );
  await screen.findByLabelText(/^Nome da clínica/);
  return userEvent.setup();
}

describe('ClinicSection', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    refreshUser.mockReset();
  });

  it('only saves when something changed, clearing what was emptied', async () => {
    const user = await renderSection();
    await expectNoAxeViolations();
    const save = screen.getByRole('button', { name: 'Salvar dados' });
    expect(save).toBeDisabled();
    const update = vi.spyOn(clinicsService, 'update').mockImplementation(async (_id, body) => ({ ...clinic, ...body }));

    await user.clear(screen.getByLabelText('E-mail da clínica'));
    await user.type(screen.getByLabelText('Telefone da clínica'), ' 1133334444 ');
    await user.click(screen.getByLabelText(/Fechar no Carnaval/));
    await user.click(save);
    expect(await screen.findByText('Dados da clínica salvos')).toBeInTheDocument();
    expect(update).toHaveBeenCalledWith('c', {
      name: 'Clínica Vida',
      email: null,
      phone: '1133334444',
      address: null,
      timeZone: 'America/Sao_Paulo',
      observesOptionalHolidays: false,
      aiEnabled: false,
    });
    expect(refreshUser).not.toHaveBeenCalled();
    await waitFor(() => expect(save).toBeDisabled());
  });

  it('warns about the agenda and reloads the clock when the zone changes', async () => {
    const user = await renderSection();
    vi.spyOn(clinicsService, 'update').mockResolvedValue({ ...clinic, timeZone: 'America/Manaus' });
    await user.selectOptions(screen.getByLabelText('Fuso horário'), 'America/Manaus');
    expect(screen.getByText(/aparecem no relógio do novo fuso/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    await waitFor(() => expect(refreshUser).toHaveBeenCalledOnce());
  });

  it('keeps a zone that is not on the list', async () => {
    await renderSection({ ...clinic, timeZone: 'Europe/Lisbon' });
    expect(screen.getByLabelText('Fuso horário')).toHaveValue('Europe/Lisbon');
  });

  it('refuses a blank name and a bad e-mail', async () => {
    const user = await renderSection();
    const update = vi.spyOn(clinicsService, 'update');
    await user.clear(screen.getByLabelText(/^Nome da clínica/));
    await user.type(screen.getByLabelText('E-mail da clínica'), ' inválido');
    await user.click(screen.getByRole('button', { name: 'Salvar dados' }));
    expect(await screen.findByText('Informe o nome da clínica')).toBeInTheDocument();
    expect(screen.getByText('E-mail inválido')).toBeInTheDocument();
    expect(update).not.toHaveBeenCalled();
  });
});
