import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProfessionalsPage } from '../Professionals';
import { professionalsService } from '../../services/professionals.service';
import type { Professional } from '../../types';

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'owner', clinicId: 'c', role: 'clinic_owner' }, isLoading: false, isAuthenticated: true }),
}));

const person = (id: string, firstName: string, userId: string) =>
  ({ id, userId, clinicId: 'c', firstName, lastName: 'Lima', specialty: 'Pilates', email: `${id}@example.test`, isActive: true }) as Professional;

describe('passwords on the professionals page', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(professionalsService, 'list').mockResolvedValue([person('paula', 'Paula', 'u-2'), person('olga', 'Olga', 'owner')]);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ProfessionalsPage />
      </QueryClientProvider>,
    );
  });

  it('keeps the password of a new professional on screen until it is noted', async () => {
    const user = userEvent.setup();
    vi.spyOn(professionalsService, 'create').mockResolvedValue({ ...person('nina', 'Nina', 'u-3'), tempPassword: 'abc123def456' });
    await user.click(await screen.findByRole('button', { name: 'Novo Profissional' }));
    await user.type(screen.getByLabelText('Nome'), 'Nina');
    await user.type(screen.getByLabelText('Sobrenome'), 'Lima');
    await user.type(screen.getByLabelText('Email'), 'nina@example.test');
    await user.type(screen.getByLabelText('Especialidade'), 'Pilates');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Senha de acesso' });
    expect(within(dialog).getByText('abc123def456')).toBeInTheDocument();
    expect(within(dialog).getByText('nina@example.test')).toBeInTheDocument();
  });

  it("renews someone's password after confirming, never the owner's own", async () => {
    const user = userEvent.setup();
    const reset = vi.spyOn(professionalsService, 'resetPassword').mockResolvedValue({ email: 'login@example.test', tempPassword: 'nova00000000' });
    await user.click(await screen.findByRole('button', { name: 'Gerar nova senha para Paula Lima' }));
    expect(screen.queryByRole('button', { name: 'Gerar nova senha para Olga Lima', hidden: true })).not.toBeInTheDocument();
    expect(reset).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Gerar senha' }));
    expect(await screen.findByText('nova00000000')).toBeInTheDocument();
    // The e-mail of the login, not the contact one.
    expect(screen.getByText('login@example.test')).toBeInTheDocument();
    expect(reset).toHaveBeenCalledWith('c', 'paula');
  });
});
