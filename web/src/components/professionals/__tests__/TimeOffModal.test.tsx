import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TimeOffModal } from '../TimeOffModal';
import { conflictLink, conflictNotice, partOfDay, timeOffPeriod, wholeDays } from '../timeOffModel';
import { scheduleService, type SavedTimeOff, type TimeOff } from '../../../services/schedule.service';
import { Toaster } from '../../ui/Toaster';
import { useToastStore } from '../../../store/toastStore';
import { setClinicTimeZone } from '../../../utils/datetime';
import { expectNoAxeViolations } from '../../../test/axe';
import type { Professional } from '../../../types';

const rafael = { id: 'p', clinicId: 'c', firstName: 'Rafael', lastName: 'Lima', specialty: 'Pilates', isActive: true } as Professional;
const vacation: TimeOff = { id: 'v', reason: 'Férias', ...wholeDays('2090-01-11', '2090-01-15') };
const first = { id: 'a1b2c3d4-0000-4000-8000-000000000001', startTime: '2090-01-12T13:00:00.000Z' };

afterEach(() => setClinicTimeZone(undefined));

describe('timeOffModel', () => {
  it("turns days and hours into instants on the clinic's clock", () => {
    expect(wholeDays('2027-01-11', '2027-01-15')).toEqual({
      startsAt: '2027-01-11T03:00:00.000Z',
      endsAt: '2027-01-16T03:00:00.000Z',
    });
    setClinicTimeZone('America/Manaus');
    expect(wholeDays('2027-01-31', '2027-01-31')).toEqual({
      startsAt: '2027-01-31T04:00:00.000Z',
      endsAt: '2027-02-01T04:00:00.000Z',
    });
    expect(partOfDay('2027-01-11', '13:00', '18:00')).toEqual({
      startsAt: '2027-01-11T17:00:00.000Z',
      endsAt: '2027-01-11T22:00:00.000Z',
    });
  });

  it('writes the period, the last day included', () => {
    expect(timeOffPeriod(wholeDays('2027-01-11', '2027-01-15'))).toBe('11/01/2027 a 15/01/2027');
    expect(timeOffPeriod(wholeDays('2027-01-11', '2027-01-11'))).toBe('11/01/2027');
    expect(timeOffPeriod(partOfDay('2027-01-11', '13:00', '18:00'))).toBe('11/01/2027, das 13:00 às 18:00');
    expect(timeOffPeriod({ startsAt: '2027-01-11T16:00:00Z', endsAt: '2027-01-12T12:30:00Z' })).toBe(
      '11/01/2027 13:00 a 12/01/2027 09:30',
    );
  });

  it('says what happens to the appointments already booked', () => {
    expect(conflictNotice(0, 'Férias')).toBe('');
    expect(conflictNotice(1, 'Férias')).toMatch(/^1 consulta já marcada cai na ausência “Férias”/);
    expect(conflictNotice(3, 'Férias')).toMatch(/^3 consultas já marcadas caem/);
  });

  it("links to the agenda on the first one's day, on the clinic's clock", () => {
    expect(conflictLink('p', { conflictingAppointments: 0, firstConflict: null })).toBeNull();
    // 01:30 in UTC is still the day before in São Paulo.
    const late = { id: first.id, startTime: '2090-01-13T01:30:00.000Z' };
    expect(conflictLink('p', { conflictingAppointments: 1, firstConflict: late })).toEqual({
      href: `/appointments?date=2090-01-12&professional=p&appointment=${first.id}`,
      label: 'Ver na agenda (12/01/2090 às 22:30)',
    });
    setClinicTimeZone('America/Manaus');
    expect(conflictLink('p', { conflictingAppointments: 3, firstConflict: late })?.label).toBe(
      'Ver a primeira na agenda (12/01/2090 às 21:30)',
    );
  });
});

describe('TimeOffModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useToastStore.setState({ toasts: [] });
  });

  async function renderModal({ mayManage = true, entries = [vacation] } = {}) {
    const list = vi.spyOn(scheduleService, 'timeOff').mockResolvedValue(entries);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <TimeOffModal clinicId="c" professional={rafael} mayManage={mayManage} onClose={() => {}} />
          <Toaster />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    await screen.findByText(entries.length ? 'Férias' : 'Nenhuma ausência marcada');
    return { user: userEvent.setup(), list, invalidate };
  }

  it('lists what is ahead, read-only for who may not change it', async () => {
    const { list } = await renderModal({ mayManage: false });
    expect(screen.getByRole('dialog', { name: 'Ausências de Rafael Lima' })).toBeInTheDocument();
    expect(screen.getByText('11/01/2090 a 15/01/2090')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith('c', 'p', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Fechar']);
    await expectNoAxeViolations();
  });

  it('registers whole days and keeps the booked appointments on screen', async () => {
    const { user, list, invalidate } = await renderModal({ entries: [] });
    const create = vi.spyOn(scheduleService, 'createTimeOff').mockResolvedValue({ ...vacation, conflictingAppointments: 2, firstConflict: first });
    await user.click(screen.getByRole('button', { name: 'Nova ausência' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Informe o dia')).toBeInTheDocument();
    expect(screen.getByText('Informe o motivo')).toBeInTheDocument();
    await expectNoAxeViolations();

    await user.type(screen.getByLabelText(/^Motivo/), 'Férias');
    fireEvent.change(screen.getByLabelText(/^Primeiro dia/), { target: { value: '2090-01-11' } });
    fireEvent.change(screen.getByLabelText(/^Último dia/), { target: { value: '2090-01-10' } });
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('O último dia não pode ser antes do primeiro')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/^Primeiro dia/), { target: { value: '2090-01-09' } });
    await waitFor(() => expect(screen.queryByText('O último dia não pode ser antes do primeiro')).not.toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/^Primeiro dia/), { target: { value: '2090-01-11' } });
    fireEvent.change(screen.getByLabelText(/^Último dia/), { target: { value: '2090-01-15' } });
    list.mockResolvedValue([vacation]);
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText(/^2 consultas já marcadas caem na ausência “Férias”/)).toBeInTheDocument();
    // Straight to the day of the first one, filtered to Rafael, with it standing out.
    expect(screen.getByRole('link', { name: 'Ver a primeira na agenda (12/01/2090 às 10:00)' })).toHaveAttribute(
      'href',
      `/appointments?date=2090-01-12&professional=p&appointment=${first.id}`,
    );
    await expectNoAxeViolations();
    expect(create).toHaveBeenCalledWith('c', 'p', {
      reason: 'Férias',
      startsAt: '2090-01-11T03:00:00.000Z',
      endsAt: '2090-01-16T03:00:00.000Z',
    });
    // In the list at once, and out of the free hours of the agenda.
    expect(await screen.findByText('11/01/2090 a 15/01/2090')).toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['availability', 'c'] });
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    // Back in the list, on the button that opened the form.
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Nova ausência' })).toHaveFocus());
  });

  it('registers part of a day, refusing one that ends before it starts or is over', async () => {
    const { user } = await renderModal({ entries: [] });
    const create = vi.spyOn(scheduleService, 'createTimeOff').mockResolvedValue({ ...vacation, conflictingAppointments: 0, firstConflict: null });
    await user.click(screen.getByRole('button', { name: 'Nova ausência' }));
    await user.click(screen.getByLabelText('Dia inteiro'));
    expect(screen.queryByLabelText(/^Último dia/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Motivo/), 'Curso');
    const fill = (day: string, from: string, to: string) => {
      fireEvent.change(screen.getByLabelText(/^Dia(?! inteiro)/), { target: { value: day } });
      fireEvent.change(screen.getByLabelText(/^Hora de saída/), { target: { value: from } });
      fireEvent.change(screen.getByLabelText(/^Hora de volta/), { target: { value: to } });
    };
    fill('2090-01-11', '18:00', '13:00');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('A volta deve ser depois da saída')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Hora de saída/), { target: { value: '12:00' } });
    await waitFor(() => expect(screen.queryByText('A volta deve ser depois da saída')).not.toBeInTheDocument());

    fill('2020-01-11', '13:00', '18:00');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Essa ausência já terminou')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    fill('2090-01-11', '13:00', '18:00');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Ausência registrada')).toBeInTheDocument();
    expect(screen.queryByText(/já marcada/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(create).toHaveBeenCalledWith('c', 'p', {
      reason: 'Curso',
      startsAt: '2090-01-11T16:00:00.000Z',
      endsAt: '2090-01-11T21:00:00.000Z',
    });
  });

  it("keeps the form open with the API's reason", async () => {
    const { user } = await renderModal({ entries: [] });
    vi.spyOn(scheduleService, 'createTimeOff').mockRejectedValue({
      response: { data: { message: 'Uma ausência pode cobrir no máximo 366 dias' } },
    });
    await user.click(screen.getByRole('button', { name: 'Nova ausência' }));
    await user.type(screen.getByLabelText(/^Motivo/), 'Licença');
    fireEvent.change(screen.getByLabelText(/^Primeiro dia/), { target: { value: '2090-01-11' } });
    fireEvent.change(screen.getByLabelText(/^Último dia/), { target: { value: '2092-01-11' } });
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Uma ausência pode cobrir no máximo 366 dias')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Nova ausência' })).toBeInTheDocument();
  });

  it('waits for the answer, which says what is in the way', async () => {
    const { user } = await renderModal({ entries: [] });
    let answer: (saved: SavedTimeOff) => void = () => {};
    vi.spyOn(scheduleService, 'createTimeOff').mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await user.click(screen.getByRole('button', { name: 'Nova ausência' }));
    await user.type(screen.getByLabelText(/^Motivo/), 'Férias');
    fireEvent.change(screen.getByLabelText(/^Primeiro dia/), { target: { value: '2090-01-11' } });
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Nova ausência' })).toBeInTheDocument();
    answer({ ...vacation, conflictingAppointments: 1, firstConflict: first });
    expect(await screen.findByText(/^1 consulta já marcada/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver na agenda (12/01/2090 às 10:00)' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Nova ausência' })).not.toBeInTheDocument();
  });

  it('offers to load again after an error', async () => {
    const list = vi.spyOn(scheduleService, 'timeOff').mockRejectedValueOnce(new Error('rede')).mockResolvedValue([vacation]);
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <TimeOffModal clinicId="c" professional={rafael} mayManage={false} onClose={() => {}} />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Férias')).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('removes after confirming', async () => {
    const { user, list } = await renderModal();
    const remove = vi.spyOn(scheduleService, 'removeTimeOff').mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'Remover Férias, 11/01/2090 a 15/01/2090' }));
    expect(remove).not.toHaveBeenCalled();
    list.mockResolvedValue([]);
    await user.click(screen.getByRole('button', { name: 'Remover' }));
    expect(await screen.findByText('Nenhuma ausência marcada')).toBeInTheDocument();
    expect(remove).toHaveBeenCalledWith('c', 'p', 'v');
    expect(screen.getByRole('dialog', { name: 'Ausências de Rafael Lima' })).toBeInTheDocument();
  });
});
