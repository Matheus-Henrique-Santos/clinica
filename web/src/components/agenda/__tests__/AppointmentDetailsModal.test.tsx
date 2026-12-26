import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppointmentDetailsModal } from '../AppointmentDetailsModal';
import { AppointmentStatus } from '../../../types';
import type { Appointment } from '../../../types';
import { expectNoAxeViolations } from '../../../test/axe';

const appointment = (status: AppointmentStatus): Appointment => ({
  id: 'a-1',
  clinicId: 'c',
  professionalId: 'pro-1',
  patientId: 'pat-1',
  // 09:00 on the clinic clock (São Paulo), whatever zone the test runs in.
  startTime: new Date('2027-03-01T09:00:00-03:00'),
  endTime: new Date('2027-03-01T09:50:00-03:00'),
  status,
  notes: 'Trazer exames',
  isActive: true,
  createdAt: new Date(),
});

function renderWith(onChangeStatus: (appointment: Appointment, status: AppointmentStatus) => Promise<void>) {
  return render(
    <AppointmentDetailsModal
      appointment={appointment(AppointmentStatus.CONFIRMED)}
      patientName="João Araújo"
      professionalName="Ana Souza"
      onClose={() => {}}
      onEdit={() => {}}
      onChangeStatus={onChangeStatus}
    />,
  );
}

function renderDetails(status: AppointmentStatus) {
  const onChangeStatus = vi.fn().mockResolvedValue(undefined);
  const onEdit = vi.fn();
  const view = render(
    <AppointmentDetailsModal
      appointment={appointment(status)}
      patientName="João Araújo"
      professionalName="Ana Souza"
      onClose={() => {}}
      onEdit={onEdit}
      onChangeStatus={onChangeStatus}
    />,
  );
  return { ...view, onChangeStatus, onEdit };
}

describe('AppointmentDetailsModal', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows when, who and the notes of the appointment', () => {
    renderDetails(AppointmentStatus.CONFIRMED);
    expect(screen.getByRole('dialog', { name: 'João Araújo' })).toBeInTheDocument();
    expect(screen.getByText(/09:00–09:50/)).toBeInTheDocument();
    expect(screen.getByText('Ana Souza')).toBeInTheDocument();
    expect(screen.getByText('Trazer exames')).toBeInTheDocument();
  });

  it('offers only the transitions the API accepts', () => {
    renderDetails(AppointmentStatus.PENDING);
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Marcar realizado' })).not.toBeInTheDocument();
  });

  it('offers done and no-show only once the session has started', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2027-03-01T08:59:00-03:00'));
      const { unmount } = render(
        <AppointmentDetailsModal
          appointment={appointment(AppointmentStatus.CONFIRMED)}
          patientName="João Araújo"
          professionalName="Ana Souza"
          onClose={() => {}}
          onEdit={() => {}}
          onChangeStatus={vi.fn()}
        />,
      );
      expect(screen.queryByRole('button', { name: 'Marcar realizado' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Faltou' })).not.toBeInTheDocument();
      expect(screen.getByText('Realizado e falta a partir das 09:00 do dia da sessão.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
      unmount();

      vi.setSystemTime(new Date('2027-03-01T09:00:00-03:00'));
      renderDetails(AppointmentStatus.CONFIRMED);
      expect(screen.getByRole('button', { name: 'Marcar realizado' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Faltou' })).toBeInTheDocument();
      expect(screen.queryByText(/Realizado e falta a partir/)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows done and no-show the minute the session starts, without reopening', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2027-03-01T08:58:30-03:00'));
      renderDetails(AppointmentStatus.CONFIRMED);
      const actions = screen.getByRole('group', { name: 'Ações do atendimento' });
      expect(actions).toHaveAccessibleDescription('Realizado e falta a partir das 09:00 do dia da sessão.');
      expect(screen.queryByRole('button', { name: 'Marcar realizado' })).not.toBeInTheDocument();

      await act(() => vi.advanceTimersByTimeAsync(89_000));
      expect(screen.queryByRole('button', { name: 'Marcar realizado' })).not.toBeInTheDocument();

      await act(() => vi.advanceTimersByTimeAsync(1_000));
      expect(screen.getByRole('button', { name: 'Marcar realizado' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Faltou' })).toBeInTheDocument();
      expect(screen.queryByText(/Realizado e falta a partir/)).not.toBeInTheDocument();
      expect(screen.getByRole('group', { name: 'Ações do atendimento' })).not.toHaveAttribute('aria-describedby');
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves no timer behind once closed', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2027-03-01T08:00:00-03:00'));
      const schedule = vi.spyOn(globalThis, 'setTimeout');
      const clear = vi.spyOn(globalThis, 'clearTimeout');
      const { unmount } = renderDetails(AppointmentStatus.CONFIRMED);
      const untilStart = schedule.mock.calls.findIndex(([, delay]) => delay === 60 * 60 * 1000);
      expect(untilStart).toBeGreaterThanOrEqual(0);
      unmount();
      expect(clear).toHaveBeenCalledWith(schedule.mock.results[untilStart].value);
      schedule.mockRestore();
      clear.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows a refused change of status inside the dialog, where it is announced', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-03-01T09:10:00-03:00'));
    const onChangeStatus = vi
      .fn()
      .mockRejectedValueOnce({ response: { status: 409, data: { message: 'A sessão ainda não começou.' } } })
      .mockResolvedValueOnce(undefined);
    renderWith(onChangeStatus);
    await userEvent.click(screen.getByRole('button', { name: 'Marcar realizado' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível atualizar o status: A sessão ainda não começou.');
    expect(screen.getByRole('dialog')).toContainElement(alert);
    expect(screen.getByRole('button', { name: 'Marcar realizado' })).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: 'Faltou' }));
    expect(onChangeStatus).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'a-1' }), AppointmentStatus.NO_SHOW);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('has no accessibility violations while waiting for the start or after a refusal', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const refuse = vi.fn().mockRejectedValue({ response: { status: 409, data: { message: 'Recusado.' } } });
    vi.setSystemTime(new Date('2027-03-01T08:30:00-03:00'));
    const waiting = renderWith(refuse);
    await expectNoAxeViolations(waiting.container.ownerDocument.body);
    waiting.unmount();

    vi.setSystemTime(new Date('2027-03-01T09:10:00-03:00'));
    const started = renderWith(refuse);
    await userEvent.click(screen.getByRole('button', { name: 'Faltou' }));
    await screen.findByRole('alert');
    await expectNoAxeViolations(started.container.ownerDocument.body);
  });

  it('asks before cancelling', async () => {
    const { onChangeStatus } = renderDetails(AppointmentStatus.CONFIRMED);
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onChangeStatus).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar agendamento' }));
    expect(onChangeStatus).toHaveBeenCalledWith(expect.objectContaining({ id: 'a-1' }), AppointmentStatus.CANCELLED);
  });

  it('is read-only once the visit happened', () => {
    renderDetails(AppointmentStatus.COMPLETED);
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
  });

  describe('undo of done and no-show', () => {
    const markedAt = '2027-03-01T09:40:00-03:00';
    const open = (props: Partial<Parameters<typeof AppointmentDetailsModal>[0]> = {}) => {
      const onUndoOutcome = vi.fn().mockResolvedValue(undefined);
      const view = render(
        <AppointmentDetailsModal
          appointment={{ ...appointment(AppointmentStatus.COMPLETED), outcomeAt: markedAt }}
          patientName="João Araújo"
          professionalName="Ana Souza"
          onClose={() => {}}
          onEdit={() => {}}
          onChangeStatus={vi.fn()}
          onUndoOutcome={onUndoOutcome}
          {...props}
        />,
      );
      return { ...view, onUndoOutcome };
    };

    it('offers it until the deadline and takes it away then, without reopening', async () => {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(new Date('2027-03-01T09:54:30-03:00'));
        const { onUndoOutcome } = open();
        const undo = screen.getByRole('button', { name: 'Desfazer' });
        expect(undo).toHaveAccessibleDescription('Marcou por engano? Dá para desfazer até as 09:55.');

        await act(() => vi.advanceTimersByTimeAsync(29_000));
        expect(screen.getByRole('button', { name: 'Desfazer' })).toBeInTheDocument();

        await act(() => vi.advanceTimersByTimeAsync(1_000));
        expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument();
        expect(screen.queryByText(/Dá para desfazer/)).not.toBeInTheDocument();
        expect(onUndoOutcome).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('undoes a no-show too, and is not offered without a mark, read-only or on other statuses', () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-03-01T09:45:00-03:00'));
      const noShow = open({ appointment: { ...appointment(AppointmentStatus.NO_SHOW), outcomeAt: markedAt } });
      expect(screen.getByRole('button', { name: 'Desfazer' })).toBeInTheDocument();
      noShow.unmount();

      for (const props of [
        { appointment: appointment(AppointmentStatus.COMPLETED) },
        { readOnly: true },
        { onUndoOutcome: undefined },
        { appointment: { ...appointment(AppointmentStatus.CANCELLED), outcomeAt: markedAt } },
      ]) {
        const view = open(props);
        expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument();
        view.unmount();
      }
    });

    it("shows the API's refusal inside the dialog and has no accessibility violations", async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-03-01T09:45:00-03:00'));
      const refused = {
        response: { status: 409, data: { message: 'A evolução desta sessão já foi assinada no prontuário: corrija com um adendo' } },
      };
      const view = open();
      view.onUndoOutcome.mockRejectedValueOnce(refused);
      await expectNoAxeViolations(view.container.ownerDocument.body);

      await userEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
      expect(view.onUndoOutcome).toHaveBeenCalledWith(expect.objectContaining({ id: 'a-1' }));
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('assinada no prontuário');
      expect(screen.getByRole('dialog')).toContainElement(alert);
      await expectNoAxeViolations(view.container.ownerDocument.body);
    });
  });

  describe('receipt', () => {
    const finished = { ...appointment(AppointmentStatus.COMPLETED), value: 120.5 };
    const open = (props: Partial<Parameters<typeof AppointmentDetailsModal>[0]> = {}) =>
      render(
        <AppointmentDetailsModal
          appointment={finished}
          patientName="João Araújo"
          professionalName="Ana Souza"
          onClose={() => {}}
          onEdit={() => {}}
          onChangeStatus={vi.fn()}
          {...props}
        />,
      );

    it('is offered only on a finished session, to who may issue it', () => {
      const { unmount } = open();
      expect(screen.queryByRole('button', { name: 'Baixar recibo' })).not.toBeInTheDocument();
      unmount();
      open({ onDownloadReceipt: vi.fn(), appointment: { ...finished, status: AppointmentStatus.CONFIRMED } });
      expect(screen.queryByRole('button', { name: 'Baixar recibo' })).not.toBeInTheDocument();
    });

    it('says why there is none', () => {
      const { unmount } = open({ onDownloadReceipt: vi.fn(), appointment: { ...finished, value: null } });
      expect(screen.getByText('Sem recibo: a sessão não tem valor informado.')).toBeInTheDocument();
      unmount();
      open({ onDownloadReceipt: vi.fn(), appointment: { ...finished, patientId: undefined } });
      expect(screen.getByText('Sem recibo: a sessão não tem paciente cadastrado.')).toBeInTheDocument();
    });

    it('takes the missing price of a finished session, which gives it a receipt', async () => {
      const unpriced = { ...finished, value: null };
      const onSetValue = vi
        .fn()
        .mockRejectedValueOnce({ response: { status: 409, data: { message: 'Clínica encerrada' } } })
        .mockResolvedValueOnce(undefined);
      open({ onDownloadReceipt: vi.fn(), onSetValue, appointment: unpriced });
      const field = screen.getByLabelText('Valor da sessão (R$)');
      const save = screen.getByRole('button', { name: 'Salvar valor' });

      for (const wrong of ['0', 'cento e vinte']) {
        await userEvent.clear(field);
        await userEvent.type(field, wrong);
        await userEvent.click(save);
        expect(field).toHaveFocus();
        expect(field).toHaveAccessibleDescription('Informe um valor como 150,00');
      }
      expect(onSetValue).not.toHaveBeenCalled();

      await userEvent.clear(field);
      await userEvent.type(field, '120,50');
      expect(field).not.toHaveAttribute('aria-invalid');
      await userEvent.click(save);
      expect(await screen.findByRole('alert')).toHaveTextContent('Clínica encerrada');
      await userEvent.click(save);
      expect(onSetValue).toHaveBeenLastCalledWith(unpriced, 120.5);
    });

    it('asks no price from who may not set it, nor for one that is there', () => {
      const { unmount } = open({ onDownloadReceipt: vi.fn(), appointment: { ...finished, value: null } });
      expect(screen.queryByLabelText('Valor da sessão (R$)')).not.toBeInTheDocument();
      unmount();
      open({ onDownloadReceipt: vi.fn(), onSetValue: vi.fn() });
      expect(screen.queryByLabelText('Valor da sessão (R$)')).not.toBeInTheDocument();
    });

    it("downloads it and shows the API's reason when it fails, inside the dialog", async () => {
      const refusal = { response: { data: new Blob([JSON.stringify({ message: 'Informe o valor da sessão.' })]) } };
      const onDownloadReceipt = vi.fn().mockRejectedValueOnce(refusal).mockResolvedValueOnce(undefined);
      open({ onDownloadReceipt });

      await userEvent.click(screen.getByRole('button', { name: 'Baixar recibo' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Informe o valor da sessão.');

      await userEvent.click(screen.getByRole('button', { name: 'Baixar recibo' }));
      expect(onDownloadReceipt).toHaveBeenLastCalledWith(finished);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });
});
