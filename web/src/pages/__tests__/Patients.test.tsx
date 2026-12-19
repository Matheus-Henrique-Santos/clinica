import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PatientsPage } from '../Patients';
import { patientsService } from '../../services/patients.service';
import type { Patient } from '../../types';

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u', clinicId: 'c', role: 'clinic_owner' }, isLoading: false, isAuthenticated: true }),
}));

const patient = (i: number) =>
  ({ id: `p-${i}`, clinicId: 'c', firstName: `Paciente${i}`, lastName: 'Teste', isActive: true }) as Patient;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PatientsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PatientsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // 60 patients on the server: a first page of 50, then the last 10.
    vi.spyOn(patientsService, 'page').mockImplementation(async (_clinic, offset = 0, limit = 50) => ({
      items: Array.from({ length: Math.max(0, Math.min(limit, 60 - offset)) }, (_, i) => patient(offset + i)),
      total: 60,
    }));
  });

  it('shows the first page and loads the rest on demand', async () => {
    renderPage();

    expect(await screen.findByText('Mostrando 50 de 60 pacientes')).toBeInTheDocument();
    expect(screen.queryByText(/Paciente50\b/)).not.toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Carregar mais' }));

    expect(await screen.findByText('Mostrando 60 de 60 pacientes')).toBeInTheDocument();
    expect(screen.getByText(/Paciente59\b/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
    expect(patientsService.page).toHaveBeenLastCalledWith('c', 50, 50);
  });

  it('asks the server when searching instead of filtering the loaded page', async () => {
    const search = vi.spyOn(patientsService, 'search').mockResolvedValue([patient(42)]);
    renderPage();
    await screen.findByText('Mostrando 50 de 60 pacientes');

    await userEvent.setup().type(screen.getByLabelText('Buscar paciente por nome, CPF ou telefone'), 'Paciente42');

    expect(await screen.findByText(/Paciente42\b/)).toBeInTheDocument();
    expect(search).toHaveBeenLastCalledWith('c', 'Paciente42');
    expect(screen.queryByText(/Mostrando \d+ de/)).not.toBeInTheDocument();
  });
});
