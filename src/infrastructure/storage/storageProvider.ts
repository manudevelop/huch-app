export interface StorageProvider {
  list(prefix: string): Promise<string[]>;
  get(path: string): Promise<Uint8Array | null>;
  put(path: string, data: Uint8Array, contentType?: string): Promise<void>;
  delete(path: string): Promise<void>;
}

function cloneBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  copy.set(bytes);
  return copy;
}

export function createMemoryStorageProvider(): StorageProvider {
  const files = new Map<string, Uint8Array<ArrayBuffer>>();

  return {
    async list(prefix: string): Promise<string[]> {
      const result: string[] = [];
      for (const path of files.keys()) {
        if (path.startsWith(prefix)) {
          result.push(path);
        }
      }
      result.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      return result;
    },

    async get(path: string): Promise<Uint8Array | null> {
      const found = files.get(path);
      return found ? cloneBytes(found) : null;
    },

    async put(path: string, data: Uint8Array): Promise<void> {
      files.set(path, cloneBytes(data));
    },

    async delete(path: string): Promise<void> {
      files.delete(path);
    },
  };
}
