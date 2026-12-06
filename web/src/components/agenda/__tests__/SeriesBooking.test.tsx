import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppointmentFormModal } from '../../appointments/AppointmentFormModal';
import { AppointmentDetailsModal } from '../AppointmentDetailsModal';
import { patientsService } from '../../../services/patients.service';
import { professionalsService } from '../../../services/professionals.service';
import { scheduleService } from '../../../services/schedule.service';
import { appointmentsService } from '../../../services/appointments.service';
import { seriesService, type SeriesPreview } from '../../../services/series.service';
import { AppointmentStatus } from '../../../types';
import type { Appointment } from '../../../types';

const preview: SeriesPreview = {
  durationMinutes: 50,
  scheduled: 2,
  complete: true,
  until: '2027-04-26',
  occurrences: [
    { date: '2027-04-19', start: '2027-04-19T12:00:00.000Z', end: '2027-04-19T12:50:00.000Z', status: 'scheduled' },
    { date: '2027-04-21', start: '2027-04-21T12:00:00.000Z', end: '2027-04-21T12:50:00.000Z', status: 'skipped', reason: 'Clínica fechada: Tiradentes' },
    { date: '2027-04-26', start: '2027-04-26T12:00:00.000Z', end: '2027-04-26T12:50:00.000Z', status: 'scheduled' },
  ],
};

function renderForm() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onSuccess = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <AppointmentFormModal
        open
        clinicId="c"
        onClose={() => {}}
        onSuccess={onSuccess}
        draft={{ start: new Date('2027-04-19T09:00:00-03:00'), professionalId: 'pro-1' }}
      />
    </QueryClientProvider>,
  );
  return { onSuccess };
}

beforeEach(() => {
  vi.spyOn(patientsService, 'search').mockResolvedValue([]);
  vi.spyOn(professionalsService, 'list').mockResolvedValue([
    { id: 'pro-1', clinicId: 'c', firstName: 'Ana', lastName: 'Souza', specialty: 'Pilates', isActive: true },
  ]);
  vi.spyOn(scheduleService, 'appointmentTypes').mockResolvedValue([]);
  vi.spyOn(appointmentsService, 'availability').mockResolvedValue({
    professionalId: 'pro-1', timeZone: 'America/Sao_Paulo', from: '', to: '', durationMinutes: 50, capacity: 1, scheduleConfigured: true, slots: [],
  });
  vi.spyOn(seriesService, 'preview').mockResolvedValue(preview);
});

describe('booking a package', () => {
  it('previews the sessions and books exactly the confirmed ones', async () => {
    const create = vi.spyOn(seriesService, 'create').mockResolvedValue({ appointments: [], complete: true });
    const { onSuccess } = renderForm();
    await screen.findByRole('option', { name: /Ana Souza/ });

    await userEvent.click(screen.getByRole('checkbox', { name: /Repetir em pacote/ }));
    // Starts on the weekday of the chosen date (Monday).
    expect(screen.getByRole('button', { name: 'segunda' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'quarta' }));

    const list = await screen.findByRole('list', { name: 'Prévia das sessões' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(within(list).getByText(/pulada: Clínica fechada: Tiradentes/)).toBeInTheDocument();
    expect(seriesService.preview).toHaveBeenLastCalledWith(
      'c',
      expect.objectContaining({ professionalId: 'pro-1', startDate: '2027-04-19', startTime: '09:00', weekdays: [1, 3], sessions: 10, durationMinutes: 50 }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Agendar 2 sessões' }));
    expect(create).toHaveBeenCalledWith(
      'c',
      expect.objectContaining({ weekdays: [1, 3], expectedStarts: ['2027-04-19T12:00:00.000Z', '2027-04-26T12:00:00.000Z'] }),
    );
    expect(onSuccess).toHaveBeenCalled();
  });

  it('asks for a new preview when the agenda changed in between', async () => {
    vi.spyOn(seriesService, 'create').mockRejectedValue({
      response: { data: { message: 'A agenda mudou desde a prévia. Gere a prévia de novo e confirme.' } },
    });
    renderForm();
    await screen.findByRole('option', { name: /Ana Souza/ });
    await userEvent.click(screen.getByRole('checkbox', { name: /Repetir em pacote/ }));
    await screen.findByRole('list', { name: 'Prévia das sessões' });
    const calls = vi.mocked(seriesService.preview).mock.calls.length;

    await userEvent.click(screen.getByRole('button', { name: 'Agendar 2 sessões' }));

    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('A agenda mudou');
    await vi.waitFor(() => expect(vi.mocked(seriesService.preview).mock.calls.length).toBeGreaterThan(calls));
  });
});

describe('package actions on a session', () => {
  const session: Appointment = {
    id: 'a-2',
    clinicId: 'c',
    professionalId: 'pro-1',
    seriesId: 's-1',
    startTime: new Date('2027-04-26T09:00:00-03:00'),
    endTime: new Date('2027-04-26T09:50:00-03:00'),
    status: AppointmentStatus.PENDING,
    isActive: true,
    createdAt: new Date(),
  };

  const renderDetails = (overrides: Partial<React.ComponentProps<typeof AppointmentDetailsModal>> = {}) =>
    render(
      <AppointmentDetailsModal
        appointment={session}
        patientName="Paciente"
        professionalName="Ana Souza"
        onClose={() => {}}
        onEdit={() => {}}
        onChangeStatus={vi.fn()}
        onCancelFollowing={vi.fn().mockResolvedValue(undefined)}
        onRescheduleFollowing={vi.fn().mockResolvedValue(undefined)}
        {...overrides}
      />,
    );

  it('moves this and the following sessions to a new time', async () => {
    const onRescheduleFollowing = vi.fn().mockResolvedValue(undefined);
    renderDetails({ onRescheduleFollowing });
    await userEvent.click(screen.getByRole('button', { name: 'Mudar horário desta e das seguintes' }));
    await userEvent.type(screen.getByLabelText('Novo horário'), '10:30');
    await userEvent.click(screen.getByRole('button', { name: 'Remarcar as seguintes' }));
    expect(onRescheduleFollowing).toHaveBeenCalledWith(session, '10:30');
  });

  it('confirms before cancelling the rest and shows a refusal inside the dialog', async () => {
    const onCancelFollowing = vi.fn().mockRejectedValue({ response: { data: { message: 'Pacote não encontrado' } } });
    renderDetails({ onCancelFollowing });
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar esta e as seguintes' }));
    expect(onCancelFollowing).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar as seguintes' }));
    expect(onCancelFollowing).toHaveBeenCalledWith(session);
    expect(await screen.findByRole('alert')).toHaveTextContent('Pacote não encontrado');
  });

  it('hides package actions for a single appointment', () => {
    renderDetails({ appointment: { ...session, seriesId: null } });
    expect(screen.queryByText('Faz parte de um pacote de sessões')).not.toBeInTheDocument();
  });
});
