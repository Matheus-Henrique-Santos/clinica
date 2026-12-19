import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReceptionSection } from '../ReceptionSection';
import { receptionistsService, type Receptionist } from '../../../services/receptionists.service';
import { Toaster } from '../../ui/Toaster';
import { expectNoAxeViolations } from '../../../test/axe';

const rita: Receptionist = { id: 'u-1', firstName: 'Rita', lastName: 'Balcão', email: 'rita@example.test' };

async function renderSection(people: Receptionist[] = [rita]) {
  vi.spyOn(receptionistsService, 'list').mockResolvedValue(people);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ReceptionSection clinicId="c" />
      <Toaster />
    </QueryClientProvider>,
  );
  await screen.findByText(people.length ? 'rita@example.test' : 'Ninguém na recepção ainda');
  return userEvent.setup();
}

async function fillForm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Novo acesso' }));
  const form = screen.getByRole('dialog', { name: 'Novo acesso da recepção' });
  await user.type(within(form).getByLabelText(/^Nome/), ' Rita ');
  await user.type(within(form).getByLabelText(/^Sobrenome/), 'Balcão');
  await user.type(within(form).getByLabelText(/^E-mail/), 'rita@example.test');
  await user.click(within(form).getByRole('button', { name: 'Criar acesso' }));
}

describe('ReceptionSection', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('creates a login and keeps the password on screen until it is closed', async () => {
    const user = await renderSection([]);
    const create = vi.spyOn(receptionistsService, 'create').mockResolvedValue({ ...rita, tempPassword: 'abc123def456' });
    await fillForm(user);

    const dialog = await screen.findByRole('dialog', { name: 'Senha de acesso' });
    expect(within(dialog).getByText('abc123def456')).toBeInTheDocument();
    expect(create).toHaveBeenCalledWith('c', { firstName: 'Rita', lastName: 'Balcão', email: 'rita@example.test' });
    await expectNoAxeViolations();
    await user.click(within(dialog).getByRole('button', { name: 'Já anotei' }));
    expect(screen.queryByText('abc123def456')).not.toBeInTheDocument();
  });

  it('says that an existing account keeps its own password', async () => {
    const user = await renderSection([]);
    vi.spyOn(receptionistsService, 'create').mockResolvedValue(rita);
    await fillForm(user);
    expect(await screen.findByText(/já tinha conta e entra com a senha de sempre/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("keeps the form open with the API's reason when it refuses", async () => {
    const user = await renderSection([]);
    vi.spyOn(receptionistsService, 'create').mockRejectedValue({
      response: { data: { message: 'Esta pessoa já faz parte da equipe' } },
    });
    await fillForm(user);
    expect(await screen.findByText('Esta pessoa já faz parte da equipe')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Novo acesso da recepção' })).toBeInTheDocument();
  });

  it('checks the fields before calling the API', async () => {
    const user = await renderSection([]);
    const create = vi.spyOn(receptionistsService, 'create');
    await user.click(screen.getByRole('button', { name: 'Novo acesso' }));
    await user.click(screen.getByRole('button', { name: 'Criar acesso' }));
    expect(await screen.findByText('Informe o nome')).toBeInTheDocument();
    expect(screen.getByText('E-mail inválido')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nome/)).toHaveFocus();
    expect(create).not.toHaveBeenCalled();
  });

  it('renews the password only after confirming', async () => {
    const user = await renderSection();
    const reset = vi.spyOn(receptionistsService, 'resetPassword').mockResolvedValue({ tempPassword: 'nova00000000' });
    await user.click(screen.getByRole('button', { name: 'Gerar nova senha para Rita Balcão' }));
    expect(reset).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Gerar senha' }));
    expect(await screen.findByText('nova00000000')).toBeInTheDocument();
    expect(reset).toHaveBeenCalledWith('c', 'u-1');
  });

  it('removes the access after confirming and refreshes the list', async () => {
    const user = await renderSection();
    const remove = vi.spyOn(receptionistsService, 'remove').mockResolvedValue();
    await expectNoAxeViolations();
    await user.click(screen.getByRole('button', { name: 'Remover acesso de Rita Balcão' }));
    vi.spyOn(receptionistsService, 'list').mockResolvedValue([]);
    await user.click(screen.getByRole('button', { name: 'Remover' }));
    expect(await screen.findByText('Ninguém na recepção ainda')).toBeInTheDocument();
    expect(remove).toHaveBeenCalledWith('c', 'u-1');
  });
});
