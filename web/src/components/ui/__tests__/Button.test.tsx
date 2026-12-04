import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button } from '../Button';

describe('Button', () => {
  it('is a primary, non-submitting button by default', () => {
    render(<Button>Salvar</Button>);
    const button = screen.getByRole('button', { name: 'Salvar' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button.className).toContain('bg-primary-700');
  });

  it('submits forms only when asked to', () => {
    render(<Button type="submit">Entrar</Button>);
    expect(screen.getByRole('button', { name: 'Entrar' })).toHaveAttribute('type', 'submit');
  });

  it('uses the danger colours for destructive actions', () => {
    render(<Button variant="danger">Excluir</Button>);
    expect(screen.getByRole('button', { name: 'Excluir' }).className).toContain('bg-danger-600');
  });

  it('blocks clicks and announces progress while loading', async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Salvando
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Salvando' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('lets callers override classes without duplicating conflicting utilities', () => {
    render(<Button className="px-8">Largo</Button>);
    const classes = screen.getByRole('button', { name: 'Largo' }).className.split(' ');
    expect(classes).toContain('px-8');
    expect(classes).not.toContain('px-4');
  });
});
