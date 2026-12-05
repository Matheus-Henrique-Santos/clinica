import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PatientRecordPage } from '../PatientRecord';
import { clinicalRecordsService } from '../../services/clinicalRecords.service';
import { professionalsService } from '../../services/professionals.service';
import type { Evolution, PatientAssessment, PatientChart } from '../../types';
import { expectNoAxeViolations } from '../../test/axe';

const auth = vi.hoisted(() => ({ role: 'clinic_owner' }));
vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'owner', clinicId: 'clinic-1', role: auth.role }, isLoading: false, isAuthenticated: true }),
}));

const signed = {
  status: 'signed',
  integrity: 'verified',
  authorUserId: 'ana',
  signedAt: '2027-04-06T12:00:00.000Z',
  painLevel: 4,
  addenda: [],
} as const;

const chart: PatientChart = {
  patient: { id: 'pat-1', firstName: 'Paula', lastName: 'Paciente', dateOfBirth: '1990-05-20' },
  evolutions: [
    {
      ...signed,
      id: 'ev-1',
      evolutionDate: '2027-04-06',
      subjective: 'Dor lombar ao levantar',
      objective: 'Flexão limitada',
      assessment: 'Boa resposta',
      plan: 'Manter conduta',
      notes: null,
    } as unknown as Evolution,
  ],
  assessments: [
    {
      ...signed,
      id: 'as-1',
      kind: 'initial',
      assessmentDate: '2027-03-30',
      chiefComplaint: 'Dor lombar há 3 meses',
      physicalExam: 'Retificação lombar',
    } as unknown as PatientAssessment,
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/patients/pat-1/record']}>
        <Routes>
          <Route path="/patients/:patientId/record" element={<PatientRecordPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  auth.role = 'clinic_owner';
  vi.restoreAllMocks();
  vi.spyOn(clinicalRecordsService, 'chart').mockResolvedValue(chart);
  vi.spyOn(professionalsService, 'list').mockResolvedValue([]);
});

describe('PatientRecordPage', () => {
  it('shows the patient’s evolutions and switches to assessments', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Paula Paciente' })).toBeInTheDocument();
    expect(screen.getByText('Nascimento: 20/05/1990')).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Sessão de 06/04/2027' })).toBeInTheDocument();
    expect(clinicalRecordsService.chart).toHaveBeenCalledWith('clinic-1', 'pat-1');

    await userEvent.click(screen.getByRole('tab', { name: /avaliações/i }));
    expect(screen.getByRole('article', { name: 'Avaliação inicial — 30/03/2027' })).toBeInTheDocument();
    expect(screen.getByText('Dor lombar há 3 meses')).toBeInTheDocument();
    await expectNoAxeViolations();
  });

  it('lets the owner read the access trail', async () => {
    vi.spyOn(clinicalRecordsService, 'accessLog').mockResolvedValue([
      {
        id: 'log-1',
        action: 'view',
        recordType: 'patient_record',
        recordId: null,
        createdAt: '2027-04-06T12:00:00.000Z',
        userId: 'bruno',
        userName: 'Bruno Fisio',
      },
    ]);
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: /trilha de acesso/i }));
    const drawer = await screen.findByRole('dialog', { name: 'Trilha de acesso' });
    expect(await within(drawer).findByText('Bruno Fisio')).toBeInTheDocument();
    expect(within(drawer).getByText(/abriu o prontuário/)).toBeInTheDocument();
  });

  it('offers writing only to users with a professional profile', async () => {
    renderPage();

    await screen.findByRole('heading', { name: 'Paula Paciente' });
    expect(screen.queryByRole('button', { name: /nova avaliação/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /adicionar adendo/i })).not.toBeInTheDocument();
  });

  it('hides the trail from professionals', async () => {
    auth.role = 'professional';
    vi.spyOn(professionalsService, 'list').mockResolvedValue([
      { id: 'pro-1', userId: 'owner', clinicId: 'clinic-1', firstName: 'Ana', lastName: 'Fisio', specialty: 'Fisioterapia', isActive: true },
    ]);
    renderPage();

    await screen.findByRole('heading', { name: 'Paula Paciente' });
    expect(screen.queryByRole('button', { name: /trilha de acesso/i })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /nova avaliação/i })).toBeInTheDocument();
  });

  it('shows the API refusal instead of an empty chart', async () => {
    vi.spyOn(clinicalRecordsService, 'chart').mockRejectedValue({
      response: { data: { message: 'Seu perfil não pode executar esta ação' } },
    });
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Seu perfil não pode executar esta ação');
  });
});
