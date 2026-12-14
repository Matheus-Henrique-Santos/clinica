import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyTheme, resolveTheme, useThemeStore } from '../themeStore';

function mockSystemDark(dark: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: dark,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

describe('themeStore', () => {
  beforeEach(() => {
    useThemeStore.setState({ preference: 'system' });
  });

  it('follows the operating system while no theme was chosen', () => {
    mockSystemDark(true);
    expect(resolveTheme('system')).toBe('dark');
    applyTheme('system');
    expect(document.documentElement).toHaveClass('dark');
  });

  it('toggles to the opposite of what is on screen and remembers the choice', () => {
    mockSystemDark(true);
    useThemeStore.getState().toggle();

    expect(useThemeStore.getState().preference).toBe('light');
    expect(document.documentElement).not.toHaveClass('dark');
    expect(localStorage.getItem('controlador-agendas-theme')).toBe('light');
  });

  it('forgets the stored choice when going back to the system theme', () => {
    mockSystemDark(false);
    useThemeStore.getState().setPreference('dark');
    expect(document.documentElement).toHaveClass('dark');

    useThemeStore.getState().setPreference('system');
    expect(localStorage.getItem('controlador-agendas-theme')).toBeNull();
    expect(document.documentElement).not.toHaveClass('dark');
  });
});
