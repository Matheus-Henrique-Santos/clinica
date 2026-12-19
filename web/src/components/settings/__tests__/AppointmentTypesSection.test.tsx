import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppointmentTypesSection } from '../AppointmentTypesSection';
import { scheduleService, type AppointmentType } from '../../../services/schedule.service';
import { Toaster } from '../../ui/Toaster';
import { expectNoAxeViolations } from '../../../test/axe';

const session: AppointmentType = { id: 't-1', clinicId: 'c', name: 'Sessão', durationMinutes: 50, defaultPrice: 1250.5, isActive: true };
const old: AppointmentType = { id: 't-2', clinicId: 'c', name: 'Retorno', durationMinutes: 30, defaultPrice: null, isActive: false };

async function renderSection() {
  vi.spyOn(scheduleService, 'appointmentTypes').mockResolvedValue([old, session]);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppointmentTypesSection clinicId="c" />
      <Toaster />
    </QueryClientProvider>,
  );
  await screen.findByText('Sessão');
  return userEvent.setup();
}

describe('AppointmentTypesSection', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('lists duration, price and what is deactivated', async () => {
    await renderSection();
    expect(screen.getByText('50 min · R$ 1.250,50')).toBeInTheDocument();
    expect(screen.getByText('30 min · sem valor padrão')).toBeInTheDocument();
    expect(screen.getAllByText('Desativado')).toHaveLength(1);
    await expectNoAxeViolations();
  });

  it('creates a type, with the price as a number', async () => {
    const user = await renderSection();
    const create = vi.spyOn(scheduleService, 'createAppointmentType').mockResolvedValue(session);
    await user.click(screen.getByRole('button', { name: 'Novo tipo' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Informe o nome')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/^Nome/), 'RPG');
    const duration = screen.getByLabelText(/^Duração/);
    await user.clear(duration);
    await user.type(duration, '47');
    await user.type(screen.getByLabelText(/^Valor padrão/), '1.120,50');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Use de 5 em 5 minutos')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    await user.clear(duration);
    await user.type(duration, '45');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Tipo de atendimento criado')).toBeInTheDocument();
    expect(create).toHaveBeenCalledWith('c', { name: 'RPG', durationMinutes: 45, defaultPrice: 1120.5 });
  });

  it('clears the price of an existing type', async () => {
    const user = await renderSection();
    const update = vi.spyOn(scheduleService, 'updateAppointmentType').mockResolvedValue(session);
    await user.click(screen.getByRole('button', { name: 'Editar Sessão' }));
    const price = screen.getByLabelText(/^Valor padrão/);
    expect(price).toHaveValue('1.250,50');
    await user.clear(price);
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Tipo de atendimento atualizado')).toBeInTheDocument();
    expect(update).toHaveBeenCalledWith('c', 't-1', { name: 'Sessão', durationMinutes: 50, defaultPrice: null });
  });

  it('reactivates and deactivates', async () => {
    const user = await renderSection();
    const update = vi
      .spyOn(scheduleService, 'updateAppointmentType')
      .mockImplementation(async (_clinic, id, body) => ({ ...(id === 't-1' ? session : old), ...body }));
    await user.click(screen.getByRole('button', { name: 'Desativar Sessão' }));
    expect(await screen.findByText('Tipo de atendimento desativado')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reativar Retorno' }));
    expect(await screen.findByText('Tipo de atendimento reativado')).toBeInTheDocument();
    expect(update.mock.calls).toEqual([
      ['c', 't-1', { isActive: false }],
      ['c', 't-2', { isActive: true }],
    ]);
  });
});
