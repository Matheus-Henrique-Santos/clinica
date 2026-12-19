import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppointmentFormModal } from '../../appointments/AppointmentFormModal';
import { appointmentsService } from '../../../services/appointments.service';
import { patientsService } from '../../../services/patients.service';
import { professionalsService } from '../../../services/professionals.service';
import { scheduleService } from '../../../services/schedule.service';
import type { Appointment, Patient, Professional } from '../../../types';
import { expectNoAxeViolations } from '../../../test/axe';

const patients: Patient[] = [
  { id: 'pat-1', clinicId: 'c', firstName: 'João', lastName: 'Araújo', phone: '11988887777', isActive: true },
  { id: 'pat-2', clinicId: 'c', firstName: 'Maria', lastName: 'Lima', isActive: true },
];
const professionals: Professional[] = [
  { id: 'pro-1', clinicId: 'c', firstName: 'Ana', lastName: 'Souza', specialty: 'Pilates', isActive: true },
];

function renderForm(props: Partial<React.ComponentProps<typeof AppointmentFormModal>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onSuccess = vi.fn();
  const onClose = vi.fn();
  const { unmount } = render(
    <QueryClientProvider client={client}>
      <AppointmentFormModal open clinicId="c" onClose={onClose} onSuccess={onSuccess} {...props} />
    </QueryClientProvider>,
  );
  return { onSuccess, onClose, unmount };
}

beforeEach(() => {
  vi.spyOn(patientsService, 'search').mockImplementation(async (_clinic, q) =>
    patients.filter((p) => `${p.firstName} ${p.lastName}`.toLowerCase().includes(q.toLowerCase())),
  );
  vi.spyOn(patientsService, 'getById').mockImplementation(async (_clinic, id) => patients.find((p) => p.id === id)!);
  vi.spyOn(professionalsService, 'list').mockResolvedValue(professionals);
  vi.spyOn(scheduleService, 'appointmentTypes').mockResolvedValue([
    { id: 'type-1', clinicId: 'c', name: 'Pilates em grupo', durationMinutes: 45, defaultPrice: 90, isActive: true },
    { id: 'type-2', clinicId: 'c', name: 'Avaliação', durationMinutes: 60, defaultPrice: 180.5, isActive: true },
    { id: 'type-3', clinicId: 'c', name: 'Retorno antigo', durationMinutes: 30, defaultPrice: null, isActive: false },
  ]);
  vi.spyOn(appointmentsService, 'availability').mockResolvedValue({
    professionalId: 'pro-1',
    timeZone: 'America/Sao_Paulo',
    from: '2027-03-01',
    to: '2027-04-30',
    durationMinutes: 45,
    capacity: 3,
    scheduleConfigured: true,
    slots: [
      { start: '2027-03-02T11:00:00.000Z', end: '2027-03-02T11:45:00.000Z', date: '2027-03-02', time: '08:00', remaining: 3 },
      { start: '2027-04-05T17:30:00.000Z', end: '2027-04-05T18:15:00.000Z', date: '2027-04-05', time: '14:30', remaining: 1 },
    ],
  });
});

describe('AppointmentFormModal', () => {
  it('books a free slot of next month with the patient and type chosen', async () => {
    const create = vi.spyOn(appointmentsService, 'create').mockResolvedValue({} as Appointment);
    const { onSuccess } = renderForm({ draft: { start: new Date('2027-03-01T09:00:00-03:00'), professionalId: 'pro-1' } });

    await userEvent.type(screen.getByRole('combobox', { name: 'Paciente' }), 'mar');
    await userEvent.click(await screen.findByRole('option', { name: /Maria Lima/ }));

    await userEvent.selectOptions(screen.getByLabelText('Tipo de atendimento'), await screen.findByRole('option', { name: 'Pilates em grupo' }));
    expect(screen.getByLabelText(/Duração/)).toHaveValue(45);

    const april = await screen.findByRole('group', { name: /abr/ });
    await userEvent.click(within(april).getByRole('button', { name: /14:30/ }));
    expect(screen.getByLabelText(/^Data/)).toHaveValue('2027-04-05');
    expect(screen.getByLabelText(/^Horário/)).toHaveValue('14:30');

    await userEvent.click(screen.getByRole('button', { name: 'Agendar' }));

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        clinicId: 'c',
        patientId: 'pat-2',
        professionalId: 'pro-1',
        appointmentTypeId: 'type-1',
        startTime: new Date('2027-04-05T14:30:00-03:00'),
        endTime: new Date('2027-04-05T15:15:00-03:00'),
      }),
    );
    expect(onSuccess).toHaveBeenCalled();
  });

  it('searches the free slots with the type, so the API sizes them', async () => {
    renderForm({ draft: { start: new Date('2030-01-07T09:00:00-03:00'), professionalId: 'pro-1' } });
    await userEvent.selectOptions(screen.getByLabelText('Tipo de atendimento'), await screen.findByRole('option', { name: 'Pilates em grupo' }));

    expect(appointmentsService.availability).toHaveBeenLastCalledWith(
      'c',
      expect.objectContaining({ professionalId: 'pro-1', appointmentTypeId: 'type-1', from: '2030-01-07' }),
    );
  });

  it('keeps the dialog open and shows the API refusal inside it', async () => {
    vi.spyOn(appointmentsService, 'create').mockRejectedValue({
      response: { data: { message: 'Não há vaga para este profissional neste horário' } },
    });
    const { onClose } = renderForm({ draft: { start: new Date('2027-03-02T08:00:00-03:00'), professionalId: 'pro-1' } });
    await screen.findByRole('option', { name: /Ana Souza/ });

    await userEvent.click(screen.getByRole('button', { name: 'Agendar' }));

    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Não há vaga');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('sends the price of the session, which the revenue reports add up', async () => {
    const create = vi.spyOn(appointmentsService, 'create').mockResolvedValue({} as Appointment);
    renderForm({ draft: { start: new Date('2027-03-02T08:00:00-03:00'), professionalId: 'pro-1' } });
    await screen.findByRole('option', { name: /Ana Souza/ });
    const value = screen.getByLabelText(/Valor da sessão/);

    await userEvent.type(value, 'cento e vinte');
    await userEvent.click(screen.getByRole('button', { name: 'Agendar' }));
    expect(await screen.findByText('Informe um valor como 150,00')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    await userEvent.clear(value);
    await userEvent.type(value, '120,5');
    await userEvent.click(screen.getByRole('button', { name: 'Agendar' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ value: 120.5 })));
  });

  it('suggests the price of the type without touching one typed by hand', async () => {
    renderForm({ draft: { start: new Date('2027-03-02T08:00:00-03:00'), professionalId: 'pro-1' } });
    const type = screen.getByLabelText('Tipo de atendimento');
    const value = screen.getByLabelText(/Valor da sessão/);
    await screen.findByRole('option', { name: 'Avaliação' });

    await userEvent.selectOptions(type, 'type-1');
    expect(value).toHaveValue('90,00');
    await userEvent.selectOptions(type, 'type-2');
    expect(value).toHaveValue('180,50');
    await userEvent.selectOptions(type, '');
    expect(value).toHaveValue('');

    await userEvent.type(value, '75');
    await userEvent.selectOptions(type, 'type-1');
    expect(value).toHaveValue('75');
  });

  it('offers a deactivated type only to the appointment that already has it', async () => {
    const start = new Date('2027-03-02T08:00:00-03:00');
    const { unmount } = renderForm({ draft: { start, professionalId: 'pro-1' } });
    await screen.findByRole('option', { name: 'Avaliação' });
    expect(screen.queryByRole('option', { name: 'Retorno antigo' })).not.toBeInTheDocument();
    unmount();

    const update = vi.spyOn(appointmentsService, 'update').mockResolvedValue({} as Appointment);
    renderForm({
      appointment: {
        id: 'a-1',
        clinicId: 'c',
        professionalId: 'pro-1',
        appointmentTypeId: 'type-3',
        startTime: start,
        endTime: new Date('2027-03-02T08:30:00-03:00'),
        status: 'confirmed',
      } as unknown as Appointment,
    });
    expect(await screen.findByRole('option', { name: 'Retorno antigo' })).toBeInTheDocument();
    expect(screen.getByLabelText('Tipo de atendimento')).toHaveValue('type-3');
    await waitFor(() => {
      const [, query] = vi.mocked(appointmentsService.availability).mock.lastCall!;
      expect(query).toMatchObject({ durationMinutes: 30 });
      expect(query).not.toHaveProperty('appointmentTypeId');
    });
    await userEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith('c', 'a-1', expect.objectContaining({ appointmentTypeId: 'type-3' })),
    );
  });

  it('requires a professional before calling the API', async () => {
    const create = vi.spyOn(appointmentsService, 'create');
    renderForm();
    await userEvent.click(screen.getByRole('button', { name: 'Agendar' }));
    expect(await screen.findByText('Selecione um profissional')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('clears the patient of an existing booking and keeps a custom duration', async () => {
    const update = vi.spyOn(appointmentsService, 'update').mockResolvedValue({} as Appointment);
    renderForm({
      appointment: {
        id: 'a-1',
        clinicId: 'c',
        professionalId: 'pro-1',
        patientId: 'pat-1',
        appointmentTypeId: 'type-1',
        startTime: new Date('2027-03-02T08:00:00-03:00'),
        endTime: new Date('2027-03-02T09:20:00-03:00'),
        notes: 'Trazer exames',
        value: 1250.5,
        status: 'confirmed',
        isActive: true,
        createdAt: new Date(),
      },
    });

    const duration = screen.getByLabelText(/Duração/);
    expect(duration).toHaveValue(80);
    expect(duration).not.toHaveAttribute('readonly');

    await screen.findByRole('option', { name: 'Pilates em grupo' });
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Paciente' })).toHaveValue('João Araújo'));
    await userEvent.click(screen.getByRole('button', { name: 'Limpar' }));
    await userEvent.clear(screen.getByLabelText('Observações'));
    expect(screen.getByLabelText(/Valor da sessão/)).toHaveValue('1.250,50');
    await userEvent.clear(screen.getByLabelText(/Valor da sessão/));
    await userEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    expect(update).toHaveBeenCalledWith(
      'c',
      'a-1',
      expect.objectContaining({ patientId: null, notes: null, value: null, appointmentTypeId: 'type-1', endTime: new Date('2027-03-02T09:20:00-03:00') }),
    );
  });

  it('has no accessibility violations', async () => {
    renderForm({ draft: { start: new Date('2027-03-01T09:00:00-03:00'), professionalId: 'pro-1' } });
    await screen.findByRole('group', { name: /abr/ });
    await expectNoAxeViolations(screen.getByRole('dialog'));
  });
});
