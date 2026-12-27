export interface DriveSession {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  folderId: string | null;
  folderName: string | null;
  autoSyncOnOnline: boolean;
  lastSyncedAt: string | null;
}

export interface PendingOAuthState {
  state: string;
  codeVerifier: string;
  redirectUri: string;
  createdAt: number;
}

export interface DriveSessionStore {
  load(): DriveSession | null;
  save(session: DriveSession): void;
  clear(): void;
}

export interface PendingOAuthStore {
  load(): PendingOAuthState | null;
  save(pending: PendingOAuthState): void;
  clear(): void;
}

const SESSION_STORAGE_KEY = 'huchapp.drive.session.v1';
const PENDING_OAUTH_KEY = 'huchapp.drive.oauth.pending.v1';

export function createMemoryDriveSessionStore(
  initial: DriveSession | null = null,
): DriveSessionStore {
  let current: DriveSession | null = initial ? { ...initial } : null;
  return {
    load() {
      return current ? { ...current } : null;
    },
    save(session) {
      current = { ...session };
    },
    clear() {
      current = null;
    },
  };
}

export function createBrowserDriveSessionStore(): DriveSessionStore {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createMemoryDriveSessionStore();
  }
  return {
    load() {
      try {
        const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<DriveSession>;
        if (typeof parsed.accessToken !== 'string' || typeof parsed.expiresAt !== 'number') {
          return null;
        }
        return {
          accessToken: parsed.accessToken,
          refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
          expiresAt: parsed.expiresAt,
          folderId: typeof parsed.folderId === 'string' ? parsed.folderId : null,
          folderName: typeof parsed.folderName === 'string' ? parsed.folderName : null,
          autoSyncOnOnline: parsed.autoSyncOnOnline !== false,
          lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
        };
      } catch {
        return null;
      }
    },
    save(session) {
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    },
    clear() {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    },
  };
}

export function createMemoryPendingOAuthStore(): PendingOAuthStore {
  let current: PendingOAuthState | null = null;
  return {
    load() {
      return current ? { ...current } : null;
    },
    save(pending) {
      current = { ...pending };
    },
    clear() {
      current = null;
    },
  };
}

export function createBrowserPendingOAuthStore(): PendingOAuthStore {
  if (typeof window === 'undefined' || !window.sessionStorage) {
    return createMemoryPendingOAuthStore();
  }
  return {
    load() {
      try {
        const raw = window.sessionStorage.getItem(PENDING_OAUTH_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<PendingOAuthState>;
        if (
          typeof parsed.state !== 'string' ||
          typeof parsed.codeVerifier !== 'string' ||
          typeof parsed.redirectUri !== 'string'
        ) {
          return null;
        }
        return {
          state: parsed.state,
          codeVerifier: parsed.codeVerifier,
          redirectUri: parsed.redirectUri,
          createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
        };
      } catch {
        return null;
      }
    },
    save(pending) {
      window.sessionStorage.setItem(PENDING_OAUTH_KEY, JSON.stringify(pending));
    },
    clear() {
      window.sessionStorage.removeItem(PENDING_OAUTH_KEY);
    },
  };
}
