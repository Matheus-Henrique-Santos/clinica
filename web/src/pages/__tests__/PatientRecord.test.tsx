import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PatientRecordPage } from '../PatientRecord';
import { professionalsService } from '../../services/professionals.service';
import { appointmentsService } from '../../services/appointments.service';
import { recordsService, type PatientRecord } from '../../services/records.service';
import type { Evolution } from '../../types';
import { expectNoAxeViolations } from '../../test/axe';

const session = vi.hoisted(() => ({ user: { id: 'u-ana', clinicId: 'c', role: 'professional' } }));
vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: session.user, isLoading: false, isAuthenticated: true }),
}));

const base = {
  clinicId: 'c',
  patientId: 'pat-1',
  professionalName: 'Ana Fisio',
  authorUserId: 'u-ana',
  signedByUserId: null,
  signedAt: null,
  integrity: null,
  addenda: [],
  createdAt: '2027-03-01T12:00:00Z',
  updatedAt: '2027-03-01T12:00:00Z',
  assessment: null,
};

const draft: Evolution = {
  ...base,
  id: 'ev-draft',
  appointmentId: 'apt-2',
  professionalId: 'pro-ana',
  evolutionDate: '2027-03-08',
  status: 'draft',
  subjective: 'Dor 4/10',
  objective: null,
  plan: 'Manter exercícios',
};

const signed: Evolution = {
  ...base,
  id: 'ev-signed',
  appointmentId: 'apt-1',
  professionalId: 'pro-ana',
  evolutionDate: '2027-03-01',
  status: 'signed',
  signedAt: '2027-03-01T13:00:00Z',
  signedByUserId: 'u-ana',
  integrity: 'altered',
  subjective: 'Dor 6/10',
  objective: 'Lasègue negativo',
  plan: 'Mobilização',
  addenda: [{ id: 'ad-1', text: 'Trouxe ressonância.', authorUserId: 'u-beto', authorName: 'Beto Fisio', createdAt: '2027-03-02T10:00:00Z' }],
};

const record: PatientRecord = {
  patient: { id: 'pat-1', firstName: 'Carla', lastName: 'Souza', diagnosis: 'Lombalgia' },
  evolutions: [draft, signed],
  assessments: [],
};

const appointment = (id: string, professionalId: string, patientId: string) => ({
  id,
  clinicId: 'c',
  professionalId,
  patientId,
  startTime: new Date(2027, 2, 15, 9),
  endTime: new Date(2027, 2, 15, 9, 50),
  status: 'confirmed' as const,
  isActive: true,
  createdAt: new Date(),
});

function renderPage(path = '/patients/pat-1/record') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/patients/:patientId/record" element={<PatientRecordPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  session.user = { id: 'u-ana', clinicId: 'c', role: 'professional' };
  vi.spyOn(recordsService, 'timeline').mockResolvedValue(record);
  vi.spyOn(professionalsService, 'list').mockResolvedValue([
    { id: 'pro-ana', clinicId: 'c', userId: 'u-ana', firstName: 'Ana', lastName: 'Fisio', specialty: 'Fisioterapia', isActive: true },
  ]);
});

const card = async (heading: RegExp) => (await screen.findByRole('heading', { name: heading })).closest('.overflow-hidden') as HTMLElement;

describe('PatientRecordPage', () => {
  it('shows the SOAP sections, the signature state and the addenda', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Carla Souza', level: 1 })).toBeInTheDocument();

    const old = await card(/1 de março/);
    expect(within(old).getByText('Conteúdo alterado após assinatura')).toBeInTheDocument();
    expect(within(old).getByText('Lasègue negativo')).toBeInTheDocument();
    expect(within(old).getByText('Trouxe ressonância.')).toBeInTheDocument();
    expect(within(old).queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();

    const recent = await card(/8 de março/);
    expect(within(recent).getByText('Rascunho')).toBeInTheDocument();
  });

  it('signs a draft only after confirmation', async () => {
    const sign = vi.spyOn(recordsService, 'sign').mockResolvedValue({});
    renderPage();
    const recent = await card(/8 de março/);

    await userEvent.click(within(recent).getByRole('button', { name: 'Assinar' }));
    expect(sign).not.toHaveBeenCalled();
    await userEvent.click(within(recent).getByRole('button', { name: 'Assinar agora' }));
    expect(sign).toHaveBeenCalledWith('c', 'evolution', 'ev-draft');
  });

  it('adds an addendum to a signed evolution', async () => {
    const add = vi.spyOn(recordsService, 'addAddendum').mockResolvedValue(signed.addenda![0]);
    renderPage();
    const old = await card(/1 de março/);
    await userEvent.click(within(old).getByRole('button', { name: 'Adicionar adendo' }));
    await userEvent.type(within(old).getByLabelText('Adendo'), 'Corrigir: dor 5/10.');
    await userEvent.click(within(old).getByRole('button', { name: 'Registrar adendo' }));
    expect(add).toHaveBeenCalledWith('c', 'evolution', 'ev-signed', 'Corrigir: dor 5/10.');
  });

  it('opens the SOAP editor for the appointment coming from the agenda', async () => {
    const create = vi.spyOn(recordsService, 'createEvolution').mockResolvedValue(draft);
    vi.spyOn(appointmentsService, 'getById').mockResolvedValue(appointment('apt-9', 'pro-ana', 'pat-1'));
    renderPage('/patients/pat-1/record?appointment=apt-9');

    const dialog = await screen.findByRole('dialog', { name: 'Registrar evolução' });
    await userEvent.type(within(dialog).getByLabelText(/S · Subjetivo/), 'Sem dor ao caminhar');
    await userEvent.type(within(dialog).getByLabelText(/P · Plano/), 'Progredir carga');
    await expectNoAxeViolations(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Salvar rascunho' }));

    expect(create).toHaveBeenCalledWith('c', 'apt-9', expect.objectContaining({ subjective: 'Sem dor ao caminhar', plan: 'Progredir carga' }));
  });

  it("ignores an appointment of another professional or patient", async () => {
    vi.spyOn(appointmentsService, 'getById').mockResolvedValue(appointment('apt-7', 'pro-beto', 'pat-1'));
    renderPage('/patients/pat-1/record?appointment=apt-7');
    await card(/8 de março/);
    await vi.waitFor(() => expect(appointmentsService.getById).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('reopens my own draft instead of creating a duplicate', async () => {
    vi.spyOn(appointmentsService, 'getById').mockResolvedValue(appointment('apt-2', 'pro-ana', 'pat-1'));
    renderPage('/patients/pat-1/record?appointment=apt-2');
    const dialog = await screen.findByRole('dialog', { name: 'Editar evolução' });
    expect(within(dialog).getByLabelText(/S · Subjetivo/)).toHaveValue('Dor 4/10');
  });

  it('lets an owner without professional profile read and audit, not write', async () => {
    session.user = { id: 'u-dona', clinicId: 'c', role: 'clinic_owner' };
    vi.spyOn(recordsService, 'accessLog').mockResolvedValue([
      { id: 'l1', action: 'sign', recordType: 'evolution', recordId: 'ev-signed', userName: 'Ana Fisio', userRole: 'professional', createdAt: '2027-03-01T13:00:00Z' },
    ]);
    renderPage();
    const recent = await card(/8 de março/);
    expect(within(recent).queryByRole('button', { name: 'Assinar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nova avaliação' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Acessos' }));
    expect(await screen.findByText(/assinou/)).toHaveTextContent('Ana Fisio assinou uma evolução');
  });
});
