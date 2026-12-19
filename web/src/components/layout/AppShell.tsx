import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { KeyRound, LogOut, Menu, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { NAV_ITEMS } from './navigation';
import { useAuth } from '../../hooks/useAuth';
import { cn } from '../../utils/cn';

function initials(firstName?: string, lastName?: string): string {
  return `${firstName?.[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase() || '?';
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5">
        <Link to="/dashboard" onClick={onNavigate} className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
          <Logo />
        </Link>
      </div>

      <nav aria-label="Principal" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role))).map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'group flex items-center gap-3 rounded-control px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus',
                isActive
                  ? 'bg-primary-50 text-primary-800 dark:bg-primary-950 dark:text-primary-200'
                  : 'text-fg-muted hover:bg-surface-muted hover:text-fg',
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={cn('size-5 shrink-0', isActive ? 'text-primary-700 dark:text-primary-300' : 'text-fg-subtle group-hover:text-fg-muted')}
                  aria-hidden="true"
                />
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="space-y-1 border-t border-line p-3">
        <div className="flex items-center gap-3 rounded-control p-2">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-100 text-sm font-semibold text-accent-800 dark:bg-accent-950 dark:text-accent-200">
            {initials(user?.firstName, user?.lastName)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-fg">
              {user?.firstName} {user?.lastName}
            </p>
            <p className="truncate text-xs text-fg-subtle">{user?.email}</p>
          </div>
        </div>
        <Link
          to="/password"
          onClick={onNavigate}
          className="mx-1 flex items-center gap-2 rounded-control px-3 py-2 text-sm font-semibold text-fg-muted transition-colors hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <KeyRound className="size-4" aria-hidden="true" />
          Trocar senha
        </Link>
        <div className="flex items-center justify-between gap-2 px-1">
          <Button variant="ghost" size="sm" onClick={handleLogout}>
            <LogOut aria-hidden="true" />
            Sair
          </Button>
          <ThemeToggle />
        </div>
      </div>
    </div>
  );
}

/** Authenticated layout: fixed sidebar on desktop, slide-over menu on mobile. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-canvas">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line bg-surface lg:block">
        <SidebarContent />
      </aside>

      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-surface/90 px-4 backdrop-blur lg:hidden">
        <Link to="/dashboard" aria-label="controlador_agendas — painel">
          <Logo />
        </Link>
        <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
          <Dialog.Trigger asChild>
            <Button variant="ghost" size="icon" aria-label="Abrir menu">
              <Menu aria-hidden="true" />
            </Button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40 data-[state=open]:animate-fade-in" />
            <Dialog.Content
              aria-describedby={undefined}
              className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] rounded-r-panel border-r border-line bg-surface shadow-overlay focus:outline-none"
            >
              <Dialog.Title className="sr-only">Menu</Dialog.Title>
              <Dialog.Close
                className="absolute right-3 top-3.5 rounded-lg p-2 text-fg-subtle hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                aria-label="Fechar menu"
              >
                <X className="size-5" aria-hidden="true" />
              </Dialog.Close>
              <SidebarContent onNavigate={() => setMenuOpen(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </header>

      <main id="conteudo" tabIndex={-1} className="focus:outline-none lg:pl-64">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</div>
      </main>
    </div>
  );
}
