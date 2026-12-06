import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppointmentDetailsModal } from '../AppointmentDetailsModal';
import { AppointmentStatus } from '../../../types';
import type { Appointment } from '../../../types';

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

function renderDetails(status: AppointmentStatus) {
  const onChangeStatus = vi.fn().mockResolvedValue(undefined);
  const onEdit = vi.fn();
  render(
    <AppointmentDetailsModal
      appointment={appointment(status)}
      patientName="João Araújo"
      professionalName="Ana Souza"
      onClose={() => {}}
      onEdit={onEdit}
      onChangeStatus={onChangeStatus}
    />,
  );
  return { onChangeStatus, onEdit };
}

describe('AppointmentDetailsModal', () => {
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
});
