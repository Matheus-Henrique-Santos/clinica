import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from '../AppShell';
import { NAV_ITEMS } from '../navigation';
import { expectNoAxeViolations } from '../../../test/axe';

const logout = vi.fn();
const session = vi.hoisted(() => ({ role: 'clinic_owner' }));

vi.mock('../../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { firstName: 'Ana', lastName: 'Souza', email: 'ana@controlador_agendas.dev', role: session.role },
    isAuthenticated: true,
    isLoading: false,
    logout,
  }),
}));

function renderShell(path = '/patients') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="*" element={<AppShell><h1>Conteúdo</h1></AppShell>} />
        <Route path="/login" element={<p>Tela de login</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('AppShell', () => {
  it('shows the product name in the sidebar and in the mobile header', () => {
    renderShell();
    const brands = screen.getAllByRole('link', { name: /^controlador_agendas/ });
    expect(brands.map((link) => link.textContent)).toEqual(['controlador_agendas', 'controlador_agendas']);
  });

  it('lists every section in the main navigation and marks the current one', () => {
    renderShell('/patients');
    const nav = screen.getByRole('navigation', { name: 'Principal' });
    const links = within(nav).getAllByRole('link');

    expect(links.map((l) => l.textContent)).toEqual(NAV_ITEMS.map((i) => i.label));
    expect(within(nav).getByRole('link', { name: 'Pacientes' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Agenda' })).not.toHaveAttribute('aria-current');
  });

  it('hides the patient records from reception', () => {
    session.role = 'receptionist';
    try {
      renderShell('/patients');
      const nav = screen.getByRole('navigation', { name: 'Principal' });
      expect(within(nav).queryByRole('link', { name: 'Prontuários' })).not.toBeInTheDocument();
      expect(within(nav).getByRole('link', { name: 'Agenda' })).toBeInTheDocument();
    } finally {
      session.role = 'clinic_owner';
    }
  });

  it('shows the signed-in user with initials', () => {
    renderShell();
    expect(screen.getByText('Ana Souza')).toBeInTheDocument();
    expect(screen.getByText('AS')).toBeInTheDocument();
  });

  it('logs out and returns to the login screen', async () => {
    renderShell();
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));
    expect(logout).toHaveBeenCalledOnce();
    expect(screen.getByText('Tela de login')).toBeInTheDocument();
  });

  it('opens the mobile menu as a dialog and closes it after navigating', async () => {
    renderShell('/dashboard');
    await userEvent.click(screen.getByRole('button', { name: 'Abrir menu' }));
    const menu = screen.getByRole('dialog', { name: 'Menu' });

    await userEvent.click(within(menu).getByRole('link', { name: 'Agenda' }));
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
  });

  it('switches between light and dark themes', async () => {
    renderShell();
    await userEvent.click(screen.getByRole('button', { name: 'Usar tema escuro' }));
    expect(document.documentElement).toHaveClass('dark');
    expect(screen.getByRole('button', { name: 'Usar tema claro' })).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    const { container } = renderShell();
    await expectNoAxeViolations(container);
  });
});
