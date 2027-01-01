export type ThemePreference = 'system' | 'light' | 'dark';

export interface UserPreferences {
  theme: ThemePreference;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const DEFAULT_USER_PREFERENCES: Readonly<UserPreferences> = {
  theme: 'system',
};

const STORAGE_KEY_PREFIX = 'huchapp:user-prefs:v1:';

export function getUserPreferencesStorageKey(userId: string): string {
  return `${STORAGE_KEY_PREFIX}${userId}`;
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

function resolveDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadUserPreferences(
  userId: string,
  storage: StorageLike | null = resolveDefaultStorage(),
): UserPreferences {
  if (!userId || !storage) {
    return { ...DEFAULT_USER_PREFERENCES };
  }

  try {
    const raw = storage.getItem(getUserPreferencesStorageKey(userId));
    if (!raw) {
      return { ...DEFAULT_USER_PREFERENCES };
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      'theme' in parsed &&
      isThemePreference((parsed as { theme: unknown }).theme)
    ) {
      return { theme: (parsed as { theme: ThemePreference }).theme };
    }
    return { ...DEFAULT_USER_PREFERENCES };
  } catch {
    return { ...DEFAULT_USER_PREFERENCES };
  }
}

export function saveUserPreferences(
  userId: string,
  preferences: UserPreferences,
  storage: StorageLike | null = resolveDefaultStorage(),
): void {
  if (!userId || !storage) {
    return;
  }
  const normalized: UserPreferences = {
    theme: isThemePreference(preferences.theme)
      ? preferences.theme
      : DEFAULT_USER_PREFERENCES.theme,
  };
  try {
    storage.setItem(
      getUserPreferencesStorageKey(userId),
      JSON.stringify(normalized),
    );
  } catch {
    // Si el almacenamiento local no está disponible (modo privado o cuota), mantenemos estado en memoria.
  }
}
