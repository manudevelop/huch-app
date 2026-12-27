export interface ReceiptBlobStore {
  put(receiptId: string, encryptedBytes: Uint8Array): Promise<void>;
  get(receiptId: string): Promise<Uint8Array | null>;
  has(receiptId: string): Promise<boolean>;
  delete(receiptId: string): Promise<void>;
}

const DB_NAME = 'huchapp-blobs';
const STORE_NAME = 'receipts';
const DB_VERSION = 1;

function cloneBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  copy.set(bytes);
  return copy;
}

export function createMemoryReceiptBlobStore(): ReceiptBlobStore {
  const blobs = new Map<string, Uint8Array<ArrayBuffer>>();
  return {
    async put(receiptId: string, encryptedBytes: Uint8Array): Promise<void> {
      blobs.set(receiptId, cloneBytes(encryptedBytes));
    },
    async get(receiptId: string): Promise<Uint8Array | null> {
      const found = blobs.get(receiptId);
      return found ? cloneBytes(found) : null;
    },
    async has(receiptId: string): Promise<boolean> {
      return blobs.has(receiptId);
    },
    async delete(receiptId: string): Promise<void> {
      blobs.delete(receiptId);
    },
  };
}

function openBlobDb(): Promise<IDBDatabase> {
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
      reject(request.error ?? new Error('No se pudo abrir el almacén local de tickets.'));
  });
}

function runBlobRequest<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openBlobDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const store = tx.objectStore(STORE_NAME);
        const req = action(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () =>
          reject(req.error ?? new Error('Error en el almacén local de tickets.'));
        tx.oncomplete = () => db.close();
        tx.onabort = () => db.close();
      }),
  );
}

export function createBrowserReceiptBlobStore(): ReceiptBlobStore {
  if (typeof globalThis.indexedDB === 'undefined') {
    return createMemoryReceiptBlobStore();
  }

  return {
    async put(receiptId: string, encryptedBytes: Uint8Array): Promise<void> {
      await runBlobRequest('readwrite', (store) =>
        store.put(cloneBytes(encryptedBytes), receiptId),
      );
    },
    async get(receiptId: string): Promise<Uint8Array | null> {
      const result = await runBlobRequest<Uint8Array | ArrayBuffer | undefined>(
        'readonly',
        (store) => store.get(receiptId),
      );
      if (!result) {
        return null;
      }
      return result instanceof Uint8Array
        ? cloneBytes(result)
        : cloneBytes(new Uint8Array(result));
    },
    async has(receiptId: string): Promise<boolean> {
      const key = await runBlobRequest<IDBValidKey | undefined>('readonly', (store) =>
        store.getKey(receiptId),
      );
      return key !== undefined;
    },
    async delete(receiptId: string): Promise<void> {
      await runBlobRequest('readwrite', (store) => store.delete(receiptId));
    },
  };
}
