import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { PatientPicker } from '../PatientPicker';
import type { Patient } from '../../../types';

const patients: Patient[] = [
  { id: 'p1', clinicId: 'c', firstName: 'Álvaro', lastName: 'Dias', isActive: true },
  { id: 'p2', clinicId: 'c', firstName: 'Alice', lastName: 'Ramos', isActive: true },
  { id: 'p3', clinicId: 'c', firstName: 'Alberto', lastName: 'Inativo', isActive: false },
];

function Harness({ onChange }: { onChange: (id: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <>
      <label htmlFor="picker">Paciente</label>
      <PatientPicker
        id="picker"
        patients={patients}
        value={value}
        onChange={(id) => {
          setValue(id);
          onChange(id);
        }}
      />
    </>
  );
}

describe('PatientPicker', () => {
  it('filters active patients ignoring accents and picks with the keyboard', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const input = screen.getByRole('combobox', { name: 'Paciente' });

    await userEvent.type(input, 'al');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Álvaro Dias', 'Alice Ramos']);
    expect(input).toHaveAttribute('aria-expanded', 'true');

    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('p2');
    expect(input).toHaveValue('Alice Ramos');
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });

  it('clears the choice to book a contact without registration', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.type(screen.getByRole('combobox'), 'dias{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('p1');

    await userEvent.tab();
    await userEvent.click(screen.getByRole('button', { name: 'Limpar' }));
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('discards typed text that was not picked', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const input = screen.getByRole('combobox');
    await userEvent.type(input, 'Fulano sem cadastro');
    await userEvent.tab();
    expect(input).toHaveValue('');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('closes only the list on Escape', async () => {
    const outer = vi.fn();
    render(
      <div onKeyDown={outer}>
        <Harness onChange={() => {}} />
      </div>,
    );
    await userEvent.type(screen.getByRole('combobox'), 'a');
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false');
    expect(outer).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }));
  });
});
