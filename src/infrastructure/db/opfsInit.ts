export const DB_FILENAME = '/huch-app.sqlite3';
export const SAH_POOL_NAME = 'huch-opfs';
export const OPFS_LOCKED_ERROR_CODE = 'OPFS_LOCKED';
export const DEFAULT_OPFS_RETRY_DELAYS_MS: readonly number[] = [150, 300, 600];

export class OpfsLockedError extends Error {
  readonly code = OPFS_LOCKED_ERROR_CODE;

  constructor(
    message = 'La base de datos local está en uso por otra pestaña o ventana de HuchApp. Cierra las demás pestañas abiertas y pulsa Reintentar para acceder sin perder tus datos.',
  ) {
    super(message);
    this.name = 'OpfsLockedError';
  }
}

export function isOpfsLockedError(error: unknown): error is OpfsLockedError {
  if (error instanceof OpfsLockedError) {
    return true;
  }
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === OPFS_LOCKED_ERROR_CODE
  );
}

export interface OpfsSAHPoolOptions {
  name: string;
  clearOnInit: boolean;
  preserveOnInitFailure: boolean;
  forceReinitIfPreviouslyFailed: boolean;
}

export interface OpfsPoolHandle<TDb> {
  OpfsSAHPoolDb: new (filename: string) => TDb;
  pauseVfs?: () => unknown;
  isPaused?: () => boolean;
}

export interface MinimalSqliteDb {
  exec(sql: string): unknown;
  close(): unknown;
}

export interface OpfsInitSqliteModule<TDb extends MinimalSqliteDb> {
  installOpfsSAHPoolVfs(opts: OpfsSAHPoolOptions): Promise<OpfsPoolHandle<TDb>>;
  createMemoryDb(): TDb;
}

export interface InitializeSqliteWithOpfsOptions<TDb extends MinimalSqliteDb> {
  sqlite3: OpfsInitSqliteModule<TDb>;
  dbFilename?: string;
  poolName?: string;
  opfsSupported?: boolean;
  retryDelaysMs?: readonly number[];
  sleep?: (ms: number) => Promise<void>;
}

export interface InitializedSqliteDb<TDb extends MinimalSqliteDb> {
  db: TDb;
  persistent: boolean;
  release: () => void;
}

export function detectOpfsApiSupport(): boolean {
  const g = globalThis as Record<string, unknown>;
  const fileHandleCtor = g.FileSystemFileHandle as
    | { prototype?: { createSyncAccessHandle?: unknown } }
    | undefined;
  const nav = g.navigator as
    | { storage?: { getDirectory?: unknown } }
    | undefined;

  return Boolean(
    g.FileSystemHandle &&
      g.FileSystemDirectoryHandle &&
      typeof fileHandleCtor?.prototype?.createSyncAccessHandle === 'function' &&
      typeof nav?.storage?.getDirectory === 'function',
  );
}

export function isOpfsUnsupportedError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  if (
    error.name === 'SecurityError' ||
    error.name === 'NotSupportedError'
  ) {
    return true;
  }
  return /missing required opfs apis|opfs api is too old|not supported/i.test(
    error.message,
  );
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function initializeSqliteWithOpfs<TDb extends MinimalSqliteDb>({
  sqlite3,
  dbFilename = DB_FILENAME,
  poolName = SAH_POOL_NAME,
  opfsSupported = detectOpfsApiSupport(),
  retryDelaysMs = DEFAULT_OPFS_RETRY_DELAYS_MS,
  sleep = defaultSleep,
}: InitializeSqliteWithOpfsOptions<TDb>): Promise<InitializedSqliteDb<TDb>> {
  const openMemoryFallback = (): InitializedSqliteDb<TDb> => {
    const memDb = sqlite3.createMemoryDb();
    memDb.exec('PRAGMA foreign_keys = ON;');
    let released = false;
    return {
      db: memDb,
      persistent: false,
      release: () => {
        if (released) return;
        released = true;
        try {
          memDb.close();
        } catch {
          // Ignora cierres duplicados.
        }
      },
    };
  };

  if (!opfsSupported) {
    return openMemoryFallback();
  }

  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    try {
      const poolUtil = await sqlite3.installOpfsSAHPoolVfs({
        name: poolName,
        clearOnInit: false,
        preserveOnInitFailure: true,
        forceReinitIfPreviouslyFailed: true,
      });
      const db = new poolUtil.OpfsSAHPoolDb(dbFilename);
      db.exec('PRAGMA foreign_keys = ON;');

      let released = false;
      return {
        db,
        persistent: true,
        release: () => {
          if (released) return;
          released = true;
          try {
            db.close();
          } catch {
            // Ignora cierres duplicados.
          }
          try {
            if (poolUtil.pauseVfs && !poolUtil.isPaused?.()) {
              poolUtil.pauseVfs();
            }
          } catch {
            // Si el VFS ya estaba pausado o cerrado, no bloquear el cierre.
          }
        },
      };
    } catch (error) {
      if (isOpfsUnsupportedError(error)) {
        return openMemoryFallback();
      }
      lastError = error;
      if (attempt < retryDelaysMs.length) {
        await sleep(retryDelaysMs[attempt]);
      }
    }
  }

  const detail =
    lastError instanceof Error && lastError.message
      ? ` (${lastError.message})`
      : '';
  throw new OpfsLockedError(
    `La base de datos local está en uso por otra pestaña o ventana de HuchApp. Cierra las demás pestañas abiertas y pulsa Reintentar para recuperar tus datos sin pérdidas.${detail}`,
  );
}
