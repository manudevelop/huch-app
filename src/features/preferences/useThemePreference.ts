import { useCallback, useEffect, useState } from 'react';
import {
  loadUserPreferences,
  saveUserPreferences,
  type ThemePreference,
} from './userPreferencesStore';

export type EffectiveTheme = 'light' | 'dark';

export const LIGHT_THEME_COLOR = '#0f766e';
export const DARK_THEME_COLOR = '#0f172a';

const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';

function getDarkMediaQueryList(): MediaQueryList | null {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return null;
  }
  return window.matchMedia(DARK_MEDIA_QUERY);
}

export function resolveEffectiveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): EffectiveTheme {
  if (preference === 'dark') {
    return 'dark';
  }
  if (preference === 'light') {
    return 'light';
  }
  return systemPrefersDark ? 'dark' : 'light';
}

export function applyThemeToDocument(effectiveTheme: EffectiveTheme): void {
  if (typeof document === 'undefined') {
    return;
  }
  const isDark = effectiveTheme === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.style.colorScheme = effectiveTheme;

  const themeMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (themeMeta) {
    themeMeta.content = isDark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
  }
}

export interface UseThemePreferenceResult {
  themePreference: ThemePreference;
  effectiveTheme: EffectiveTheme;
  setThemePreference: (nextTheme: ThemePreference) => void;
}

export function useThemePreference(
  activeUserId: string | null,
): UseThemePreferenceResult {
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(
    () => getDarkMediaQueryList()?.matches ?? false,
  );

  const [storedState, setStoredState] = useState<{
    userId: string | null;
    theme: ThemePreference;
  }>(() => ({
    userId: activeUserId,
    theme: activeUserId ? loadUserPreferences(activeUserId).theme : 'system',
  }));

  const themePreference: ThemePreference =
    storedState.userId === activeUserId
      ? storedState.theme
      : activeUserId
        ? loadUserPreferences(activeUserId).theme
        : 'system';

  useEffect(() => {
    const mql = getDarkMediaQueryList();
    if (!mql) {
      setSystemPrefersDark(false);
      return;
    }

    setSystemPrefersDark(mql.matches);

    function handleChange(event: MediaQueryListEvent) {
      setSystemPrefersDark(event.matches);
    }

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handleChange);
      return () => {
        mql.removeEventListener('change', handleChange);
      };
    }

    // Fallback para navegadores antiguos con addListener
    mql.addListener(handleChange);
    return () => {
      mql.removeListener(handleChange);
    };
  }, []);

  const effectiveTheme = resolveEffectiveTheme(
    themePreference,
    systemPrefersDark,
  );

  useEffect(() => {
    applyThemeToDocument(effectiveTheme);
  }, [effectiveTheme]);

  const setThemePreference = useCallback(
    (nextTheme: ThemePreference) => {
      if (!activeUserId) {
        return;
      }
      saveUserPreferences(activeUserId, { theme: nextTheme });
      setStoredState({ userId: activeUserId, theme: nextTheme });
    },
    [activeUserId],
  );

  return {
    themePreference,
    effectiveTheme,
    setThemePreference,
  };
}
