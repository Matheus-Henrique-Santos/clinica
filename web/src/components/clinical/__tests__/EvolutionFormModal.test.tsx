import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EvolutionFormModal } from '../EvolutionFormModal';
import { appointmentsService } from '../../../services/appointments.service';
import { evolutionsService } from '../../../services/evolutions.service';
import { patientsService } from '../../../services/patients.service';
import { professionalsService } from '../../../services/professionals.service';
import { AppointmentStatus, type Appointment, type Evolution } from '../../../types';

const session = (id: string, status: AppointmentStatus, patientId?: string): Appointment => ({
  id,
  clinicId: 'clinic-1',
  professionalId: 'pro-ana',
  patientId,
  startTime: new Date('2027-04-06T11:00:00Z'),
  endTime: new Date('2027-04-06T11:50:00Z'),
  status,
  isActive: true,
  createdAt: new Date(),
});

function renderModal(props: Partial<React.ComponentProps<typeof EvolutionFormModal>> = {}) {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <EvolutionFormModal open onClose={onClose} clinicId="clinic-1" currentUserId="user-ana" onSaved={onSaved} {...props} />
    </QueryClientProvider>,
  );
  return { onSaved, onClose };
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(professionalsService, 'list').mockResolvedValue([
    { id: 'pro-ana', userId: 'user-ana', clinicId: 'clinic-1', firstName: 'Ana', lastName: 'Fisio', specialty: 'Fisioterapia', isActive: true },
  ]);
  vi.spyOn(patientsService, 'list').mockResolvedValue([
    { id: 'pat-1', clinicId: 'clinic-1', firstName: 'Paula', lastName: 'Paciente', isActive: true },
  ]);
  vi.spyOn(appointmentsService, 'list').mockResolvedValue([
    session('open', AppointmentStatus.COMPLETED, 'pat-1'),
    session('documented', AppointmentStatus.COMPLETED, 'pat-1'),
    session('cancelled', AppointmentStatus.CANCELLED, 'pat-1'),
    session('no-patient', AppointmentStatus.CONFIRMED),
  ]);
  vi.spyOn(evolutionsService, 'list').mockResolvedValue([{ appointmentId: 'documented' } as Evolution]);
});

describe('EvolutionFormModal', () => {
  it('offers only the professional’s sessions that still need a note', async () => {
    renderModal();

    const select = await screen.findByLabelText(/sessão/i);
    await screen.findByRole('option', { name: /paula paciente/i });
    const options = within(select).getAllByRole('option').map((o) => o.getAttribute('value'));
    expect(options).toEqual(['', 'open']);
    expect(appointmentsService.list).toHaveBeenCalledWith(
      'clinic-1',
      expect.objectContaining({ professionalId: 'pro-ana' }),
    );
  });

  it('creates a draft from the chosen session, sending blanks as null', async () => {
    const create = vi.spyOn(evolutionsService, 'create').mockResolvedValue({ id: 'ev-1' } as Evolution);
    const { onSaved, onClose } = renderModal();

    await screen.findByRole('option', { name: /paula paciente/i });
    await userEvent.selectOptions(screen.getByLabelText(/sessão/i), 'open');
    await userEvent.type(screen.getByLabelText(/S — Subjetivo/), 'Dor 6/10 ao levantar');
    await userEvent.selectOptions(screen.getByLabelText(/Dor \(EVA/), '6');
    await userEvent.click(screen.getByRole('button', { name: /salvar rascunho/i }));

    expect(create).toHaveBeenCalledWith('clinic-1', 'open', {
      subjective: 'Dor 6/10 ao levantar',
      objective: null,
      assessment: null,
      plan: null,
      painLevel: 6,
      notes: null,
    });
    expect(onSaved).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('requires a session and shows API errors inside the dialog', async () => {
    vi.spyOn(evolutionsService, 'create').mockRejectedValue({
      response: { data: { message: 'Este atendimento já tem uma evolução' } },
    });
    renderModal();

    await screen.findByRole('option', { name: /paula paciente/i });
    await userEvent.click(screen.getByRole('button', { name: /salvar rascunho/i }));
    expect(await screen.findByText('Escolha a sessão atendida')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText(/sessão/i), 'open');
    await userEvent.click(screen.getByRole('button', { name: /salvar rascunho/i }));
    expect(await within(screen.getByRole('dialog')).findByText('Este atendimento já tem uma evolução')).toBeInTheDocument();
  });

  it('explains when the user has no professional profile', async () => {
    renderModal({ currentUserId: 'owner-without-profile' });

    expect(await screen.findByText('Sem cadastro de profissional')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /salvar rascunho/i })).toBeDisabled();
  });
});
