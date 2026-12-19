import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HolidaysSection } from '../HolidaysSection';
import { byRelevance, holidayPeriod } from '../holidayModel';
import { scheduleService, type ClinicHoliday } from '../../../services/schedule.service';
import { Toaster } from '../../ui/Toaster';
import { expectNoAxeViolations } from '../../../test/axe';

const entry = (id: string, startDate: string, over: Partial<ClinicHoliday> = {}): ClinicHoliday => ({
  id,
  name: id,
  type: 'closure',
  startDate,
  endDate: startDate,
  recurringYearly: false,
  ...over,
});
const recess = entry('Recesso', '2090-12-27', { endDate: '2090-12-31' });
const city = entry('Aniversário da cidade', '2020-01-25', { type: 'municipal', recurringYearly: true });
const works = entry('Reforma', '2021-08-02');

describe('holidayModel', () => {
  it('writes the period', () => {
    expect(holidayPeriod(recess)).toBe('27/12/2090 a 31/12/2090');
    expect(holidayPeriod(works)).toBe('02/08/2021');
    expect(holidayPeriod(city)).toBe('Todo ano, 25 de janeiro');
  });

  it('puts the next closed day first and the past last', () => {
    const soon = entry('Congresso', '2027-03-10');
    const running = entry('Obra', '2027-02-01', { endDate: '2027-02-20' });
    const later = entry('Padroeira', '2028-06-13', { recurringYearly: true, type: 'municipal' });
    const order = byRelevance([works, later, city, soon, entry('Antiga', '2019-01-01'), running], '2027-02-10');
    // 25 January has passed this year, so it comes back in 2028.
    expect(order.map((h) => h.name)).toEqual([
      'Obra',
      'Congresso',
      'Aniversário da cidade',
      'Padroeira',
      'Reforma',
      'Antiga',
    ]);
  });
});

describe('HolidaysSection', () => {
  beforeEach(() => vi.restoreAllMocks());

  async function renderSection() {
    vi.spyOn(scheduleService, 'clinicHolidays').mockResolvedValue([city, works, recess]);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <HolidaysSection clinicId="c" />
        <Toaster />
      </QueryClientProvider>,
    );
    await screen.findByText('Recesso');
    return userEvent.setup();
  }

  it('lists the entries and marks the past ones', async () => {
    await renderSection();
    expect(screen.getByText('27/12/2090 a 31/12/2090 · Clínica fechada')).toBeInTheDocument();
    expect(screen.getByText('Todo ano, 25 de janeiro · Feriado municipal')).toBeInTheDocument();
    expect(within(screen.getByText('Reforma').closest('li')!).getByText('Já passou')).toBeInTheDocument();
    expect(screen.getAllByText('Já passou')).toHaveLength(1);
    await expectNoAxeViolations();
  });

  it('registers a period, refusing one that ends before it starts', async () => {
    const user = await renderSection();
    const create = vi.spyOn(scheduleService, 'createClinicHoliday').mockResolvedValue(recess);
    await user.click(screen.getByRole('button', { name: 'Novo dia fechado' }));
    await user.type(screen.getByLabelText(/^Nome/), 'Férias coletivas');
    fireEvent.change(screen.getByLabelText(/^Primeiro dia/), { target: { value: '2027-01-10' } });
    fireEvent.change(screen.getByLabelText(/^Último dia/), { target: { value: '2027-01-05' } });
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('O último dia não pode ser antes do primeiro')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^Último dia/), { target: { value: '2027-01-15' } });
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Dia fechado cadastrado')).toBeInTheDocument();
    expect(create).toHaveBeenCalledWith('c', {
      name: 'Férias coletivas',
      type: 'closure',
      startDate: '2027-01-10',
      endDate: '2027-01-15',
      recurringYearly: false,
    });
  });

  it('offers the yearly repetition only to holidays, which then take a single day', async () => {
    const user = await renderSection();
    const update = vi.spyOn(scheduleService, 'updateClinicHoliday').mockResolvedValue(recess);
    await user.click(screen.getByRole('button', { name: 'Editar Recesso' }));
    expect(screen.queryByLabelText(/Repete todo ano/)).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/^Motivo/), 'state');
    await user.click(screen.getByLabelText(/Repete todo ano/));
    expect(screen.queryByLabelText(/^Último dia/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Dia fechado atualizado')).toBeInTheDocument();
    expect(update).toHaveBeenCalledWith('c', 'Recesso', {
      name: 'Recesso',
      type: 'state',
      startDate: '2090-12-27',
      endDate: '2090-12-27',
      recurringYearly: true,
    });
  });

  it('removes after confirming', async () => {
    const user = await renderSection();
    const remove = vi.spyOn(scheduleService, 'removeClinicHoliday').mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'Remover Reforma' }));
    expect(remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Remover' }));
    expect(await screen.findByText('Dia fechado removido')).toBeInTheDocument();
    expect(remove).toHaveBeenCalledWith('c', 'Reforma');
  });
});
