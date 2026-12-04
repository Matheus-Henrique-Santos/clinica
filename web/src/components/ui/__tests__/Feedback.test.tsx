import { describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Users } from 'lucide-react';
import { Badge } from '../Badge';
import { EmptyState } from '../EmptyState';
import { CardGridSkeleton } from '../Skeleton';
import { Toaster } from '../Toaster';
import { Button } from '../Button';
import { toast, useToastStore } from '../../../store/toastStore';
import { expectNoAxeViolations } from '../../../test/axe';

describe('Badge', () => {
  it('applies the tone colours and an optional status dot', () => {
    const { container } = render(
      <Badge tone="success" dot>
        Realizado
      </Badge>,
    );
    const badge = screen.getByText('Realizado');
    expect(badge.className).toContain('bg-success-50');
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe('EmptyState', () => {
  it('shows the message and the call to action', async () => {
    const { container } = render(
      <EmptyState icon={Users} title="Nenhum paciente" description="Cadastre o primeiro." action={<Button>Novo paciente</Button>} />,
    );
    expect(screen.getByRole('heading', { name: 'Nenhum paciente' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Novo paciente' })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});

describe('CardGridSkeleton', () => {
  it('announces loading once instead of reading every placeholder', () => {
    render(<CardGridSkeleton count={4} />);
    expect(screen.getByRole('status', { name: 'Carregando' })).toBeInTheDocument();
  });
});

describe('Toaster', () => {
  it('announces toasts in a live region and lets the user dismiss them', async () => {
    useToastStore.setState({ toasts: [] });
    const { container } = render(<Toaster />);
    expect(container.querySelector('[aria-live="polite"]')).not.toBeNull();

    act(() => toast.success('Paciente salvo', 'Os dados foram atualizados.'));
    act(() => toast.error('Falha ao salvar'));

    expect(screen.getByText('Paciente salvo')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Falha ao salvar');

    await userEvent.click(screen.getAllByRole('button', { name: 'Fechar notificação' })[0]);
    expect(screen.queryByText('Paciente salvo')).not.toBeInTheDocument();
  });
});
