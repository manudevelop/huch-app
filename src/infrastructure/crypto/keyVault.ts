export interface KeyVault {
  saveKey(householdId: string, key: CryptoKey): Promise<void>;
  loadKey(householdId: string): Promise<CryptoKey | null>;
  clearKey(householdId: string): Promise<void>;
}

const DB_NAME = 'huchapp-keyvault';
const STORE_NAME = 'master_keys';
const DB_VERSION = 1;

export function createMemoryKeyVault(): KeyVault {
  const keys = new Map<string, CryptoKey>();
  return {
    async saveKey(householdId: string, key: CryptoKey): Promise<void> {
      keys.set(householdId, key);
    },
    async loadKey(householdId: string): Promise<CryptoKey | null> {
      return keys.get(householdId) ?? null;
    },
    async clearKey(householdId: string): Promise<void> {
      keys.delete(householdId);
    },
  };
}

function openKeyVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('No se pudo abrir la bóveda de claves IndexedDB.'));
  });
}

function runStoreRequest<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openKeyVaultDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const store = tx.objectStore(STORE_NAME);
        const req = action(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () =>
          reject(req.error ?? new Error('Error operando en la bóveda de claves.'));
        tx.oncomplete = () => db.close();
        tx.onabort = () => db.close();
      }),
  );
}

export function createBrowserKeyVault(): KeyVault {
  if (typeof globalThis.indexedDB === 'undefined') {
    return createMemoryKeyVault();
  }

  return {
    async saveKey(householdId: string, key: CryptoKey): Promise<void> {
      await runStoreRequest('readwrite', (store) => store.put(key, householdId));
    },
    async loadKey(householdId: string): Promise<CryptoKey | null> {
      const result = await runStoreRequest<CryptoKey | undefined>('readonly', (store) =>
        store.get(householdId),
      );
      return result ?? null;
    },
    async clearKey(householdId: string): Promise<void> {
      await runStoreRequest('readwrite', (store) => store.delete(householdId));
    },
  };
}
