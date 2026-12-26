import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../../App';
import { ChangePasswordPage } from '../ChangePassword';
import { MemoryRouter } from 'react-router-dom';
import { authService } from '../../services/auth.service';
import { useAuthStore } from '../../store/authStore';
import { useToastStore } from '../../store/toastStore';
import { UserRole, type User } from '../../types';
import { expectNoAxeViolations } from '../../test/axe';

const ana: User = {
  id: 'u',
  email: 'ana@example.test',
  firstName: 'Ana',
  lastName: 'Lima',
  role: UserRole.PROFESSIONAL,
  clinicId: 'c',
  isActive: true,
  mustChangePassword: true,
};

vi.mock('../Dashboard', () => ({ DashboardPage: () => <h1>Painel</h1> }));

const fill = async (user: ReturnType<typeof userEvent.setup>, current: string, next: string, repeated = next) => {
  for (const [label, value] of [[/^Senha (atual|provisória)/, current], [/^Nova senha/, next], [/^Repita/, repeated]] as const) {
    await user.clear(screen.getByLabelText(label));
    await user.type(screen.getByLabelText(label), value);
  }
};

describe('a handed out password', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useToastStore.setState({ toasts: [] });
    localStorage.setItem('access_token', 'temporary');
    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: true });
  });

  it('leads any address to the change, without the menu, and then on to the dashboard', async () => {
    const profile = vi.spyOn(authService, 'getProfile').mockResolvedValue(ana);
    const change = vi
      .spyOn(authService, 'changePassword')
      .mockResolvedValue({ access_token: 'own', user: { ...ana, mustChangePassword: false } });
    window.history.pushState({}, '', '/patients');
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Crie a sua senha' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/password');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    await expectNoAxeViolations();

    const user = userEvent.setup();
    await fill(user, 'abc123def456', 'minha-senha-nova');
    profile.mockResolvedValue({ ...ana, mustChangePassword: false });
    await user.click(screen.getByRole('button', { name: 'Salvar e entrar' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Painel' })).toBeInTheDocument();
    expect(change).toHaveBeenCalledWith('abc123def456', 'minha-senha-nova');
    expect(localStorage.getItem('access_token')).toBe('own');
    expect(screen.getByRole('navigation', { name: 'Principal' })).toBeInTheDocument();
  });

  it('asks again when the profile answers about the previous token', async () => {
    let late: (user: User) => void = () => {};
    const old = new Promise<User>((resolve) => (late = resolve));
    vi.spyOn(authService, 'getProfile').mockImplementation(() =>
      localStorage.getItem('access_token') === 'temporary' ? old : Promise.resolve({ ...ana, mustChangePassword: false }),
    );
    window.history.pushState({}, '', '/dashboard');
    render(<App />);
    expect(screen.getByText('Carregando...')).toBeInTheDocument();
    // Changed in another tab while this one was still loading.
    localStorage.setItem('access_token', 'own');
    await act(async () => late(ana));
    expect(await screen.findByRole('heading', { level: 1, name: 'Painel' })).toBeInTheDocument();
  });

  it('calls the password being replaced "provisória", in the checks and in the refusal', async () => {
    vi.spyOn(authService, 'getProfile').mockResolvedValue(ana);
    const change = vi
      .spyOn(authService, 'changePassword')
      .mockRejectedValue({ response: { status: 422, data: { code: 'wrong_temporary_password', message: 'A senha provisória não confere' } } });
    window.history.pushState({}, '', '/password');
    render(<App />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Salvar e entrar' }));
    expect(await screen.findByText('Informe a senha provisória')).toBeInTheDocument();
    await fill(user, 'abc123def456', 'abc123def456');
    await user.click(screen.getByRole('button', { name: 'Salvar e entrar' }));
    expect(await screen.findByText('Escolha uma senha diferente da provisória')).toBeInTheDocument();
    expect(screen.queryByText(/da atual/)).not.toBeInTheDocument();
    await fill(user, 'chute-errado', 'minha-senha-nova');
    await user.click(screen.getByRole('button', { name: 'Salvar e entrar' }));
    expect(await screen.findByText('A senha provisória não confere')).toBeInTheDocument();
    expect(change).toHaveBeenCalledTimes(1);
    await expectNoAxeViolations();
  });

  it('may be left for later by signing out', async () => {
    vi.spyOn(authService, 'getProfile').mockResolvedValue(ana);
    window.history.pushState({}, '', '/password');
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sair' }));
    expect(await screen.findByText('Faça login na sua conta')).toBeInTheDocument();
    expect(localStorage.getItem('access_token')).toBeNull();
  });
});

describe('changing the password at will', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    useAuthStore.setState({ user: { ...ana, mustChangePassword: false }, isAuthenticated: true, isLoading: false });
    render(
      <MemoryRouter>
        <ChangePasswordPage />
      </MemoryRouter>,
    );
  });

  it('checks the new one before sending it', async () => {
    const change = vi.spyOn(authService, 'changePassword');
    const user = userEvent.setup();
    expect(screen.getByRole('heading', { level: 1, name: 'Trocar senha' })).toBeInTheDocument();
    await fill(user, 'a-senha-atual', 'curta');
    await user.click(screen.getByRole('button', { name: 'Trocar senha' }));
    expect(await screen.findByText('A senha deve ter no mínimo 8 caracteres')).toBeInTheDocument();
    await fill(user, 'a-senha-atual', 'nova-senha-123', 'nova-senha-124');
    await user.click(screen.getByRole('button', { name: 'Trocar senha' }));
    expect(await screen.findByText('As senhas não conferem')).toBeInTheDocument();
    // Correcting either of the two settles it.
    await user.clear(screen.getByLabelText(/^Nova senha/));
    await user.type(screen.getByLabelText(/^Nova senha/), 'nova-senha-124');
    await waitFor(() => expect(screen.queryByText('As senhas não conferem')).not.toBeInTheDocument());
    await fill(user, 'a-senha-atual', 'a-senha-atual');
    await user.click(screen.getByRole('button', { name: 'Trocar senha' }));
    expect(await screen.findByText('Escolha uma senha diferente da atual')).toBeInTheDocument();
    expect(change).not.toHaveBeenCalled();
    await expectNoAxeViolations();
  });

  it('shows why the API refused, keeping the session', async () => {
    vi.spyOn(authService, 'changePassword').mockRejectedValue({ response: { status: 422, data: { message: 'A senha atual não confere' } } });
    const user = userEvent.setup();
    await fill(user, 'chute-errado', 'nova-senha-123');
    await user.click(screen.getByRole('button', { name: 'Trocar senha' }));
    expect(await screen.findByText('A senha atual não confere')).toBeInTheDocument();
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });
});
