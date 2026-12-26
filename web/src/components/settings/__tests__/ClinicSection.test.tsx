import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClinicSection } from '../ClinicSection';
import { aiService } from '../../../services/ai.service';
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

const installed = { enabled: false, installed: true, clinicConsent: false };

async function renderSection(data: Clinic = clinic, status: Awaited<ReturnType<typeof aiService.status>> | Error = installed) {
  vi.spyOn(clinicsService, 'getById').mockResolvedValue(data);
  if (status instanceof Error) vi.spyOn(aiService, 'status').mockRejectedValue(status);
  else vi.spyOn(aiService, 'status').mockResolvedValue(status);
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

  it('says when the assistant is on but this installation has no provider', async () => {
    await renderSection(
      { ...clinic, aiEnabled: true, aiEnabledAt: '2026-12-01T12:00:00Z' } as Clinic,
      { enabled: false, installed: false, clinicConsent: true },
    );
    const note = await screen.findByText(/Ligado, mas sem provedor configurado/);
    expect(note).toHaveAttribute('id', 'ai-provider-missing');
    const toggle = screen.getByLabelText(/Usar o assistente de IA/);
    expect(toggle).toBeChecked();
    expect(toggle.getAttribute('aria-describedby')).toContain('ai-provider-missing');
    await expectNoAxeViolations();
  });

  it('warns while turning it on without a provider, and stops when unticked', async () => {
    const user = await renderSection(clinic, { enabled: false, installed: false, clinicConsent: false });
    await waitFor(() => expect(aiService.status).toHaveBeenCalledWith('c'));
    expect(screen.queryByText(/sem provedor configurado/i)).not.toBeInTheDocument();
    const toggle = screen.getByLabelText(/Usar o assistente de IA/);
    await user.click(toggle);
    expect(await screen.findByText(/^Sem provedor configurado/)).toBeInTheDocument();
    await user.click(toggle);
    expect(screen.queryByText(/sem provedor configurado/i)).not.toBeInTheDocument();
    expect(toggle.getAttribute('aria-describedby')).toBe('ai-consent-help');
  });

  it('says nothing about the provider when there is one', async () => {
    await renderSection({ ...clinic, aiEnabled: true } as Clinic, { enabled: true, installed: true, clinicConsent: true });
    await waitFor(() => expect(aiService.status).toHaveBeenCalled());
    expect(screen.queryByText(/sem provedor configurado/i)).not.toBeInTheDocument();
  });

  it('does not invent a missing provider when the status check fails', async () => {
    await renderSection({ ...clinic, aiEnabled: true } as Clinic, new Error('rede'));
    await waitFor(() => expect(aiService.status).toHaveBeenCalled());
    expect(screen.queryByText(/sem provedor configurado/i)).not.toBeInTheDocument();
  });
});
