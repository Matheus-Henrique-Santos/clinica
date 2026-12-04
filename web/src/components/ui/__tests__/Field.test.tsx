import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Field } from '../Field';
import { Input } from '../Input';
import { Select } from '../Select';
import { expectNoAxeViolations } from '../../../test/axe';

describe('Field', () => {
  it('links the label to the control', () => {
    render(
      <Field label="Nome">
        <Input />
      </Field>,
    );
    expect(screen.getByLabelText('Nome')).toBeInstanceOf(HTMLInputElement);
  });

  it('marks the control invalid and describes it with the error', () => {
    render(
      <Field label="E-mail" error="Informe um e-mail válido" hint="Usado para login">
        <Input type="email" />
      </Field>,
    );
    const input = screen.getByLabelText('E-mail');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Informe um e-mail válido');
    expect(screen.getByRole('alert')).toHaveTextContent('Informe um e-mail válido');
    expect(screen.queryByText('Usado para login')).not.toBeInTheDocument();
  });

  it('shows the hint when there is no error and flags required fields', () => {
    render(
      <Field label="Telefone" hint="Com DDD" required>
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText(/Telefone/);
    expect(input).toHaveAccessibleDescription('Com DDD');
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('keeps an id passed to the control', () => {
    render(
      <Field label="Status">
        <Select id="status">
          <option>Todos</option>
        </Select>
      </Field>,
    );
    expect(screen.getByLabelText('Status')).toHaveAttribute('id', 'status');
  });

  it('has no accessibility violations', async () => {
    const { container } = render(
      <form>
        <Field label="Nome" error="Obrigatório" required>
          <Input />
        </Field>
        <Field label="Profissional" hint="Opcional">
          <Select>
            <option value="">Selecione…</option>
          </Select>
        </Field>
      </form>,
    );
    await expectNoAxeViolations(container);
  });
});
