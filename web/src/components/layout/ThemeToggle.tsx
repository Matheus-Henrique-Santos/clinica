import { Moon, Sun } from 'lucide-react';
import { Button } from '../ui/Button';
import { resolveTheme, useThemeStore } from '../../store/themeStore';

export function ThemeToggle({ className }: { className?: string }) {
  const preference = useThemeStore((state) => state.preference);
  const toggle = useThemeStore((state) => state.toggle);
  const isDark = resolveTheme(preference) === 'dark';

  return (
    <Button
      variant="ghost"
      size="icon"
      className={className}
      onClick={toggle}
      aria-label={isDark ? 'Usar tema claro' : 'Usar tema escuro'}
      title={isDark ? 'Tema claro' : 'Tema escuro'}
    >
      {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </Button>
  );
}
