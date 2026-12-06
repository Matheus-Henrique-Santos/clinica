import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { PatientPicker } from '../PatientPicker';
import { patientsService } from '../../../services/patients.service';
import type { Patient } from '../../../types';

// What the API returns: active patients only, matched ignoring accents.
const patients: Patient[] = [
  { id: 'p1', clinicId: 'c', firstName: 'Álvaro', lastName: 'Dias', isActive: true },
  { id: 'p2', clinicId: 'c', firstName: 'Alice', lastName: 'Ramos', isActive: true },
];
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

let search: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  search = vi
    .spyOn(patientsService, 'search')
    .mockImplementation(async (_clinic, q) => patients.filter((p) => fold(`${p.firstName} ${p.lastName}`).includes(fold(q))));
  vi.spyOn(patientsService, 'getById').mockImplementation(async (_clinic, id) => patients.find((p) => p.id === id)!);
});

function Harness({ onChange, initial = '' }: { onChange: (id: string) => void; initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <label htmlFor="picker">Paciente</label>
      <PatientPicker
        id="picker"
        clinicId="c"
        value={value}
        onChange={(id) => {
          setValue(id);
          onChange(id);
        }}
      />
    </>
  );
}

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('PatientPicker', () => {
  it('searches the server once typing pauses and picks with the keyboard', async () => {
    const onChange = vi.fn();
    renderWithClient(<Harness onChange={onChange} />);
    const input = screen.getByRole('combobox', { name: 'Paciente' });

    await userEvent.type(input, 'al');
    await screen.findAllByRole('option');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Álvaro Dias', 'Alice Ramos']);
    // Debounced: one request for the whole word, not one per keystroke.
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('c', 'al');
    expect(input).toHaveAttribute('aria-expanded', 'true');

    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('p2');
    expect(input).toHaveValue('Alice Ramos');
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });

  it('clears the choice to book a contact without registration', async () => {
    const onChange = vi.fn();
    renderWithClient(<Harness onChange={onChange} />);
    await userEvent.type(screen.getByRole('combobox'), 'dias');
    await screen.findByRole('option', { name: /Álvaro Dias/ });
    await userEvent.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('p1');

    await userEvent.tab();
    await userEvent.click(screen.getByRole('button', { name: 'Limpar' }));
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('discards typed text that was not picked', async () => {
    const onChange = vi.fn();
    renderWithClient(<Harness onChange={onChange} />);
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'Fulano sem cadastro');
    await userEvent.tab();
    expect(input).toHaveValue('');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('closes only the list on Escape', async () => {
    const outer = vi.fn();
    renderWithClient(
      <div onKeyDown={outer}>
        <Harness onChange={() => {}} />
      </div>,
    );
    await userEvent.type(screen.getByRole('combobox'), 'a');
    await screen.findAllByRole('option');
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false');
    expect(outer).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }));
  });

  it('says when nothing matches and never lists without a search', async () => {
    renderWithClient(<Harness onChange={() => {}} />);
    const input = screen.getByRole('combobox');

    await userEvent.click(input);
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(search).not.toHaveBeenCalled();

    await userEvent.type(input, 'zzz');
    expect(await screen.findByText('Nenhum paciente encontrado.')).toBeInTheDocument();
  });

  it('shows the name of a patient chosen before', async () => {
    renderWithClient(<Harness onChange={() => {}} initial="p2" />);
    await waitFor(() => expect(screen.getByRole('combobox')).toHaveValue('Alice Ramos'));
    expect(search).not.toHaveBeenCalled();
  });
});
