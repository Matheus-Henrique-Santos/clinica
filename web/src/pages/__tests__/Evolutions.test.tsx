import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EvolutionsPage } from '../Evolutions';
import { patientsService } from '../../services/patients.service';
import type { Patient } from '../../types';

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u', clinicId: 'c', role: 'professional' }, isLoading: false, isAuthenticated: true }),
}));

const patient = (i: number, firstName = `Paciente${i}`) =>
  ({ id: `p-${i}`, clinicId: 'c', firstName, lastName: 'Teste', isActive: true }) as Patient;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <EvolutionsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('EvolutionsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // 60 patients on the server: a first page of 50, then the last 10.
    vi.spyOn(patientsService, 'page').mockImplementation(async (_clinic, offset = 0, limit = 50) => ({
      items: Array.from({ length: Math.max(0, Math.min(limit, 60 - offset)) }, (_, i) => patient(offset + i)),
      total: 60,
    }));
    vi.spyOn(patientsService, 'search').mockResolvedValue([patient(99, 'Lúcia')]);
  });

  it('pages the patients instead of loading them all', async () => {
    renderPage();

    expect(await screen.findByText('Mostrando 50 de 60 pacientes')).toBeInTheDocument();
    expect(patientsService.page).toHaveBeenCalledTimes(1);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Carregar mais' }));

    expect(await screen.findByText('Mostrando 60 de 60 pacientes')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Paciente59 Teste/ })).toHaveAttribute('href', '/patients/p-59/record');
  });

  it('asks the server once the typing settles', async () => {
    renderPage();
    await screen.findByText('Mostrando 50 de 60 pacientes');

    await userEvent.setup().type(screen.getByLabelText('Buscar paciente'), 'lucia');

    expect(await screen.findByRole('link', { name: /Lúcia Teste/ })).toHaveAttribute('href', '/patients/p-99/record');
    expect(patientsService.search).toHaveBeenCalledTimes(1);
    expect(patientsService.search).toHaveBeenCalledWith('c', 'lucia');
  });
});
