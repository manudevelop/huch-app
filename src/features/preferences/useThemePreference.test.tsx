import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveUserPreferences } from './userPreferencesStore';
import {
  DARK_THEME_COLOR,
  LIGHT_THEME_COLOR,
  useThemePreference,
} from './useThemePreference';

interface MockMediaQueryList {
  matches: boolean;
  media: string;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  dispatchChange: (nextMatches: boolean) => void;
}

function createMockMatchMedia(initialDark: boolean): MockMediaQueryList {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const mql: MockMediaQueryList = {
    matches: initialDark,
    media: '(prefers-color-scheme: dark)',
    addEventListener: vi.fn((event: string, cb: (e: MediaQueryListEvent) => void) => {
      if (event === 'change') {
        listeners.add(cb);
      }
    }),
    removeEventListener: vi.fn((event: string, cb: (e: MediaQueryListEvent) => void) => {
      if (event === 'change') {
        listeners.delete(cb);
      }
    }),
    dispatchChange(nextMatches: boolean) {
      mql.matches = nextMatches;
      for (const listener of listeners) {
        listener({ matches: nextMatches, media: mql.media } as MediaQueryListEvent);
      }
    },
  };
  return mql;
}

function ThemeHarness({ activeUserId }: { activeUserId: string | null }) {
  const { themePreference, effectiveTheme, setThemePreference } =
    useThemePreference(activeUserId);

  return (
    <div>
      <span data-testid="pref">{themePreference}</span>
      <span data-testid="effective">{effectiveTheme}</span>
      <button type="button" onClick={() => setThemePreference('system')}>
        set-system
      </button>
      <button type="button" onClick={() => setThemePreference('light')}>
        set-light
      </button>
      <button type="button" onClick={() => setThemePreference('dark')}>
        set-dark
      </button>
    </div>
  );
}

describe('useThemePreference', () => {
  const originalMatchMedia = window.matchMedia;
  let themeMeta: HTMLMetaElement;

  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = '';
    document.head.querySelectorAll('meta[name="theme-color"]').forEach((el) => el.remove());
    themeMeta = document.createElement('meta');
    themeMeta.name = 'theme-color';
    themeMeta.content = LIGHT_THEME_COLOR;
    document.head.appendChild(themeMeta);
  });

  afterEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: originalMatchMedia,
    });
  });

  it('sigue prefers-color-scheme cuando activeUserId es null y sincroniza DOM y theme-color', () => {
    const mql = createMockMatchMedia(true);
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn(() => mql),
    });

    render(<ThemeHarness activeUserId={null} />);

    expect(screen.getByTestId('pref')).toHaveTextContent('system');
    expect(screen.getByTestId('effective')).toHaveTextContent('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(themeMeta.content).toBe(DARK_THEME_COLOR);

    act(() => {
      mql.dispatchChange(false);
    });

    expect(screen.getByTestId('effective')).toHaveTextContent('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(themeMeta.content).toBe(LIGHT_THEME_COLOR);
  });

  it('carga y aplica de inmediato la preferencia guardada al cambiar activeUserId y vuelve a sistema al cerrar sesión', async () => {
    const user = userEvent.setup();
    const mql = createMockMatchMedia(false);
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn(() => mql),
    });

    saveUserPreferences('user-ana', { theme: 'dark' });
    saveUserPreferences('user-luis', { theme: 'light' });

    const { rerender } = render(<ThemeHarness activeUserId="user-ana" />);
    expect(screen.getByTestId('pref')).toHaveTextContent('dark');
    expect(screen.getByTestId('effective')).toHaveTextContent('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(themeMeta.content).toBe(DARK_THEME_COLOR);

    rerender(<ThemeHarness activeUserId="user-luis" />);
    expect(screen.getByTestId('pref')).toHaveTextContent('light');
    expect(screen.getByTestId('effective')).toHaveTextContent('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(themeMeta.content).toBe(LIGHT_THEME_COLOR);

    // Luis cambia a oscuro y persiste solo para él
    await user.click(screen.getByRole('button', { name: 'set-dark' }));
    expect(screen.getByTestId('pref')).toHaveTextContent('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // Cerrar sesión vuelve a seguir el SO (en este caso claro)
    rerender(<ThemeHarness activeUserId={null} />);
    expect(screen.getByTestId('pref')).toHaveTextContent('system');
    expect(screen.getByTestId('effective')).toHaveTextContent('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(themeMeta.content).toBe(LIGHT_THEME_COLOR);
  });

  it('degrada con seguridad a modo claro si window.matchMedia no existe', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: undefined,
    });

    render(<ThemeHarness activeUserId={null} />);

    expect(screen.getByTestId('pref')).toHaveTextContent('system');
    expect(screen.getByTestId('effective')).toHaveTextContent('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(themeMeta.content).toBe(LIGHT_THEME_COLOR);
  });
});
