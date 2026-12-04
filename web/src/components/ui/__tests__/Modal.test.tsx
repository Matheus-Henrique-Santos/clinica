import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Modal } from '../Modal';
import { ConfirmDialog } from '../ConfirmDialog';
import { Drawer } from '../Drawer';
import { Button } from '../Button';
import { Toaster } from '../Toaster';
import { toast, useToastStore } from '../../../store/toastStore';
import { expectNoAxeViolations } from '../../../test/axe';

describe('Modal', () => {
  it('renders nothing while closed', () => {
    render(
      <Modal open={false} onClose={() => {}} title="Novo paciente">
        conteúdo
      </Modal>,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is an accessible dialog named by its title and described by its description', () => {
    render(
      <Modal open onClose={() => {}} title="Novo paciente" description="Dados básicos">
        <input aria-label="Nome" />
      </Modal>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Novo paciente' });
    expect(dialog).toHaveAccessibleDescription('Dados básicos');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it('closes on Escape and on the close button', async () => {
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} title="Agendamento">
        texto
      </Modal>,
    );
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('stays open when the user dismisses a toast shown over it', async () => {
    const onClose = vi.fn();
    useToastStore.setState({ toasts: [] });
    render(
      <>
        <Modal open onClose={onClose} title="Novo agendamento">
          <input aria-label="Data" />
        </Modal>
        <Toaster />
      </>,
    );
    act(() => toast.error('Horário indisponível'));
    const dismiss = document.querySelector<HTMLButtonElement>('[data-toaster] button')!;
    await userEvent.click(dismiss, { pointerEventsCheck: 0 });

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Novo agendamento' })).toBeInTheDocument();
  });

  it('renders the footer actions', () => {
    render(
      <Modal open onClose={() => {}} title="Editar" footer={<Button>Salvar</Button>}>
        corpo
      </Modal>,
    );
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    render(
      <Modal open onClose={() => {}} title="Novo paciente" footer={<Button>Salvar</Button>}>
        <label>
          Nome <input />
        </label>
      </Modal>,
    );
    await expectNoAxeViolations();
  });
});

describe('ConfirmDialog', () => {
  it('confirms with the danger action and cancels with the outline one', async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<ConfirmDialog open onClose={onClose} onConfirm={onConfirm} title="Remover paciente?" confirmLabel="Remover" />);

    const confirm = screen.getByRole('button', { name: 'Remover' });
    expect(confirm.className).toContain('bg-danger-600');
    await userEvent.click(confirm);
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('cannot be dismissed while the action is running', async () => {
    const onClose = vi.fn();
    render(<ConfirmDialog open onClose={onClose} onConfirm={() => {}} title="Remover?" isLoading />);

    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Confirmar' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
  });
});

describe('Drawer', () => {
  it('opens as a named dialog and closes on Escape', async () => {
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose} title="Resumo do paciente">
        detalhes
      </Drawer>,
    );
    expect(screen.getByRole('dialog', { name: 'Resumo do paciente' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });
});
