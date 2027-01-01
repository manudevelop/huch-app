import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_USER_PREFERENCES,
  getUserPreferencesStorageKey,
  loadUserPreferences,
  saveUserPreferences,
  type StorageLike,
} from './userPreferencesStore';

describe('userPreferencesStore', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('devuelve las preferencias por defecto (theme: system) cuando no hay datos guardados', () => {
    expect(loadUserPreferences('user-1')).toEqual(DEFAULT_USER_PREFERENCES);
    expect(loadUserPreferences('user-1').theme).toBe('system');
  });

  it('guarda y recupera preferencias aisladas por userId en localStorage con la clave versionada', () => {
    saveUserPreferences('user-ana', { theme: 'dark' });
    saveUserPreferences('user-luis', { theme: 'light' });

    expect(window.localStorage.getItem(getUserPreferencesStorageKey('user-ana'))).toBe(
      JSON.stringify({ theme: 'dark' }),
    );
    expect(loadUserPreferences('user-ana')).toEqual({ theme: 'dark' });
    expect(loadUserPreferences('user-luis')).toEqual({ theme: 'light' });
    expect(loadUserPreferences('user-otro')).toEqual({ theme: 'system' });
  });

  it('recupera de forma segura ante JSON corrupto o valores de tema desconocidos', () => {
    window.localStorage.setItem(
      getUserPreferencesStorageKey('user-corrupto'),
      '{not-valid-json',
    );
    window.localStorage.setItem(
      getUserPreferencesStorageKey('user-invalido'),
      JSON.stringify({ theme: 'neon-purple' }),
    );
    window.localStorage.setItem(
      getUserPreferencesStorageKey('user-null'),
      'null',
    );

    expect(loadUserPreferences('user-corrupto')).toEqual({ theme: 'system' });
    expect(loadUserPreferences('user-invalido')).toEqual({ theme: 'system' });
    expect(loadUserPreferences('user-null')).toEqual({ theme: 'system' });
  });

  it('tolera errores de almacenamiento bloqueado sin lanzar excepciones', () => {
    const brokenStorage: StorageLike = {
      getItem: vi.fn(() => {
        throw new Error('SecurityError');
      }),
      setItem: vi.fn(() => {
        throw new Error('QuotaExceededError');
      }),
    };

    expect(loadUserPreferences('user-1', brokenStorage)).toEqual({ theme: 'system' });
    expect(() =>
      saveUserPreferences('user-1', { theme: 'dark' }, brokenStorage),
    ).not.toThrow();
  });
});
