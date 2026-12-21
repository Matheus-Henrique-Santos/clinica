import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Modal } from '../Modal';
import { ConfirmDialog } from '../ConfirmDialog';
import { Drawer } from '../Drawer';
import { FormError } from '../FormError';
import { Button } from '../Button';
import { TempPasswordModal } from '../TempPasswordModal';
import { Toaster } from '../Toaster';
import { toast, useToastStore } from '../../../store/toastStore';
import { expectNoAxeViolations } from '../../../test/axe';

/** A list that stays open under the confirmation of each item. */
function Stack() {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [items, setItems] = useState(['Férias']);
  return (
    <>
      <button onClick={() => setOpen(true)}>Ausências</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Lista">
        {items.map((item) => (
          <button key={item} onClick={() => setConfirming(true)}>{`Remover ${item}`}</button>
        ))}
      </Modal>
      <ConfirmDialog
        open={confirming}
        title="Confirmar"
        confirmLabel="Remover"
        onClose={() => setConfirming(false)}
        onConfirm={() => {
          setItems([]);
          setConfirming(false);
        }}
      />
    </>
  );
}

/** A form that, once saved, opens a second dialog. */
function Chain() {
  const [step, setStep] = useState<'form' | 'password' | null>(null);
  return (
    <>
      <button onClick={() => setStep('form')}>Novo acesso</button>
      <Modal open={step === 'form'} onClose={() => setStep(null)} title="Acesso">
        <button onClick={() => setStep('password')}>Criar</button>
      </Modal>
      <Modal open={step === 'password'} onClose={() => setStep(null)} title="Senha">
        abc
      </Modal>
    </>
  );
}

function EventLikeOpener() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <span onClick={() => setOpen(true)}>Consulta</span>
      <Modal open={open} onClose={() => setOpen(false)} title="Detalhes">
        texto
      </Modal>
    </>
  );
}

function RemovableItem() {
  const [there, setThere] = useState(true);
  const [asking, setAsking] = useState(false);
  return (
    <>
      {there && <button onClick={() => setAsking(true)}>Remover item</button>}
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setThere(false);
          setAsking(false);
        }}
        title="Remover?"
      />
    </>
  );
}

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

  it.each([
    ['modal', Modal],
    ['drawer', Drawer],
  ])('keeps the %s open when the user dismisses a toast shown over it', async (_name, Dialog) => {
    const onClose = vi.fn();
    useToastStore.setState({ toasts: [] });
    render(
      <>
        <Dialog open onClose={onClose} title="Novo agendamento">
          <input aria-label="Data" />
        </Dialog>
        <Toaster />
      </>,
    );
    act(() => toast.error('Horário indisponível'));
    const dismiss = document.querySelector<HTMLButtonElement>('[data-toaster] button')!;
    await userEvent.click(dismiss, { pointerEventsCheck: 0 });
    // Radix reports the outside click only after the event is over.
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(document.querySelector('[data-toaster] button')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Novo agendamento' })).toBeInTheDocument();
  });

  it('gives the focus back to what opened it, also after a chain of dialogs', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Chain />);
    const opener = screen.getByRole('button', { name: 'Novo acesso' });
    await user.click(opener);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(opener).toHaveFocus());

    await user.click(opener);
    await user.click(screen.getByRole('button', { name: 'Criar' }));
    expect(await screen.findByRole('dialog', { name: 'Senha' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(opener).toHaveFocus());
    unmount();
  });

  it('does not send a mouse user back to the button of an earlier dialog', async () => {
    const user = userEvent.setup();
    render(
      <main id="conteudo" tabIndex={-1}>
        <Chain />
        <EventLikeOpener />
      </main>,
    );
    const earlier = screen.getByRole('button', { name: 'Novo acesso' });
    await user.click(earlier);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(earlier).toHaveFocus());
    earlier.blur();

    // Like an appointment on the agenda, clicking it focuses nothing.
    fireEvent.click(screen.getByText('Consulta'));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
  });

  it('brings the reason of a refusal into view', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const { rerender } = render(<FormError message={null} />);
    expect(scroll).not.toHaveBeenCalled();
    rerender(<FormError message="Não há vaga neste horário" />);
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('moves the focus to the content when what opened it is gone', async () => {
    const user = userEvent.setup();
    render(
      <main id="conteudo" tabIndex={-1}>
        <RemovableItem />
      </main>,
    );
    await user.click(screen.getByRole('button', { name: 'Remover item' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
  });

  it('keeps a form open on a click outside, but not a plain dialog', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onClose = vi.fn();
    const { rerender } = render(
      <Modal open onClose={onClose} title="Novo tipo">
        <form>
          <input aria-label="Nome" />
        </form>
      </Modal>,
    );
    await user.click(document.body);
    expect(onClose).not.toHaveBeenCalled();
    rerender(
      <Modal open onClose={onClose} title="Detalhes">
        texto
      </Modal>,
    );
    await user.click(document.body);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('shows a password until someone says it was noted', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onClose = vi.fn();
    render(<TempPasswordModal credentials={{ name: 'Rita', email: 'r@example.test', tempPassword: 'abc' }} onClose={onClose} />);
    expect(screen.getByRole('button', { name: 'Copiar' })).toHaveFocus();
    await user.keyboard('{Escape}');
    await user.click(document.body);
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Já anotei' }));
    expect(onClose).toHaveBeenCalledOnce();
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

describe('stacked dialogs', () => {
  it('give the focus back to the dialog below, then to the page', async () => {
    const user = userEvent.setup();
    render(<Stack />);
    await user.click(screen.getByRole('button', { name: 'Ausências' }));
    await user.click(screen.getByRole('button', { name: 'Remover Férias' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remover Férias' })).toHaveFocus());

    // The item is gone with its button: the focus stays inside the list.
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Lista' })).toHaveFocus());

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ausências' })).toHaveFocus());
  });
});
