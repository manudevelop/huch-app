import type { StorageProvider } from './storageProvider';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const KNOWN_SUBFOLDERS = ['changes', 'snapshots', 'receipts'] as const;

export type AccessTokenGetter = (options?: {
  forceRefresh?: boolean;
}) => Promise<string>;

export interface GoogleDriveStorageOptions {
  folderId: string;
  getAccessToken: AccessTokenGetter;
  fetchImpl?: typeof fetch;
}

export interface CreateDriveFolderOptions {
  name: string;
  getAccessToken: AccessTokenGetter;
  fetchImpl?: typeof fetch;
}

export function extractDriveFolderId(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error(
      'Introduce el identificador o el enlace de la carpeta compartida de Google Drive.',
    );
  }

  const folderUrlMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderUrlMatch?.[1]) {
    return folderUrlMatch[1];
  }

  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch?.[1]) {
    return idParamMatch[1];
  }

  if (/^[a-zA-Z0-9_-]{4,}$/.test(trimmed)) {
    return trimmed;
  }

  throw new Error(
    'No se pudo extraer un identificador de carpeta de Google Drive válido.',
  );
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function splitRelativePath(path: string): { dir: string | null; name: string } {
  const clean = path.replace(/^\/+/, '');
  const slashIndex = clean.indexOf('/');
  if (slashIndex === -1) {
    return { dir: null, name: clean };
  }
  return {
    dir: clean.slice(0, slashIndex),
    name: clean.slice(slashIndex + 1),
  };
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  content: Uint8Array,
  contentType: string,
): { body: Uint8Array<ArrayBuffer>; boundary: string } {
  const boundary = 'huchapp_drive_boundary_7f9a3e';
  const encoder = new TextEncoder();
  const part1 = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
      metadata,
    )}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
  );
  const part3 = encoder.encode(`\r\n--${boundary}--`);

  const combined = new Uint8Array(
    new ArrayBuffer(part1.byteLength + content.byteLength + part3.byteLength),
  );
  combined.set(part1, 0);
  combined.set(content, part1.byteLength);
  combined.set(part3, part1.byteLength + content.byteLength);
  return { body: combined, boundary };
}

async function authorizedFetch(
  url: string,
  init: RequestInit,
  getAccessToken: AccessTokenGetter,
  fetchImpl: typeof fetch,
): Promise<Response> {
  const send = async (token: string) => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    return fetchImpl(url, { ...init, headers });
  };

  const token = await getAccessToken();
  const response = await send(token);
  if (response.status !== 401) {
    return response;
  }

  const refreshedToken = await getAccessToken({ forceRefresh: true });
  return send(refreshedToken);
}

export async function createGoogleDriveFolder({
  name,
  getAccessToken,
  fetchImpl = fetch,
}: CreateDriveFolderOptions): Promise<{ folderId: string; folderName: string }> {
  const folderName = name.trim() || 'HuchApp';
  const res = await authorizedFetch(
    `${DRIVE_FILES_API}?fields=id,name&supportsAllDrives=true`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({
        name: folderName,
        mimeType: FOLDER_MIME,
      }),
    },
    getAccessToken,
    fetchImpl,
  );
  if (!res.ok) {
    throw new Error(
      `No se pudo crear la carpeta del hogar en Google Drive (HTTP ${res.status}).`,
    );
  }
  const data = (await res.json()) as { id: string; name: string };
  return { folderId: data.id, folderName: data.name };
}

export function createGoogleDriveStorageProvider({
  folderId,
  getAccessToken,
  fetchImpl = fetch,
}: GoogleDriveStorageOptions): StorageProvider {
  const subfolderCache = new Map<string, string>();

  async function driveQueryFiles(
    q: string,
  ): Promise<Array<{ id: string; name: string; mimeType: string }>> {
    const all: Array<{ id: string; name: string; mimeType: string }> = [];
    let pageToken: string | undefined;

    do {
      const url = new URL(DRIVE_FILES_API);
      url.searchParams.set('q', q);
      url.searchParams.set('fields', 'nextPageToken,files(id,name,mimeType)');
      url.searchParams.set('pageSize', '1000');
      url.searchParams.set('orderBy', 'createdTime asc');
      url.searchParams.set('supportsAllDrives', 'true');
      url.searchParams.set('includeItemsFromAllDrives', 'true');
      if (pageToken) {
        url.searchParams.set('pageToken', pageToken);
      }

      const res = await authorizedFetch(
        url.toString(),
        { method: 'GET' },
        getAccessToken,
        fetchImpl,
      );
      if (!res.ok) {
        throw new Error(`Error al listar archivos en Google Drive (HTTP ${res.status}).`);
      }

      const body = (await res.json()) as {
        files?: Array<{ id: string; name: string; mimeType: string }>;
        nextPageToken?: string;
      };
      if (body.files) {
        all.push(...body.files);
      }
      pageToken = body.nextPageToken;
    } while (pageToken);

    return all;
  }

  async function findSubfolderId(dirName: string): Promise<string | null> {
    const cached = subfolderCache.get(dirName);
    if (cached) {
      return cached;
    }
    const q = `'${escapeDriveQueryValue(folderId)}' in parents and name = '${escapeDriveQueryValue(
      dirName,
    )}' and mimeType = '${FOLDER_MIME}' and trashed = false`;
    const found = await driveQueryFiles(q);
    if (found.length > 0) {
      subfolderCache.set(dirName, found[0].id);
      return found[0].id;
    }
    return null;
  }

  async function ensureSubfolderId(dirName: string): Promise<string> {
    const existing = await findSubfolderId(dirName);
    if (existing) {
      return existing;
    }

    const res = await authorizedFetch(
      `${DRIVE_FILES_API}?fields=id,name&supportsAllDrives=true`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({
          name: dirName,
          mimeType: FOLDER_MIME,
          parents: [folderId],
        }),
      },
      getAccessToken,
      fetchImpl,
    );
    if (!res.ok) {
      throw new Error(
        `No se pudo crear la subcarpeta "${dirName}" en Google Drive (HTTP ${res.status}).`,
      );
    }
    const created = (await res.json()) as { id: string };
    subfolderCache.set(dirName, created.id);
    return created.id;
  }

  async function findFileId(parentId: string, name: string): Promise<string | null> {
    const q = `'${escapeDriveQueryValue(parentId)}' in parents and name = '${escapeDriveQueryValue(
      name,
    )}' and mimeType != '${FOLDER_MIME}' and trashed = false`;
    const found = await driveQueryFiles(q);
    return found[0]?.id ?? null;
  }

  async function listFilesInParent(
    parentId: string,
    pathPrefix: string,
  ): Promise<string[]> {
    const q = `'${escapeDriveQueryValue(parentId)}' in parents and mimeType != '${FOLDER_MIME}' and trashed = false`;
    const files = await driveQueryFiles(q);
    return files.map((f) => `${pathPrefix}${f.name}`);
  }

  return {
    async list(prefix: string): Promise<string[]> {
      const cleanPrefix = prefix.replace(/^\/+/, '');
      const results: string[] = [];

      if (cleanPrefix.includes('/')) {
        const dir = cleanPrefix.slice(0, cleanPrefix.indexOf('/'));
        const subId = await findSubfolderId(dir);
        if (!subId) {
          return [];
        }
        const entries = await listFilesInParent(subId, `${dir}/`);
        results.push(...entries.filter((p) => p.startsWith(cleanPrefix)));
      } else {
        const rootEntries = await listFilesInParent(folderId, '');
        results.push(...rootEntries.filter((p) => p.startsWith(cleanPrefix)));
        for (const sub of KNOWN_SUBFOLDERS) {
          if (cleanPrefix === '' || `${sub}/`.startsWith(cleanPrefix)) {
            const subId = await findSubfolderId(sub);
            if (subId) {
              const entries = await listFilesInParent(subId, `${sub}/`);
              results.push(...entries.filter((p) => p.startsWith(cleanPrefix)));
            }
          }
        }
      }

      results.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      return results;
    },

    async get(path: string): Promise<Uint8Array | null> {
      const { dir, name } = splitRelativePath(path);
      const parentId = dir ? await findSubfolderId(dir) : folderId;
      if (!parentId) {
        return null;
      }
      const fileId = await findFileId(parentId, name);
      if (!fileId) {
        return null;
      }

      const res = await authorizedFetch(
        `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
        { method: 'GET' },
        getAccessToken,
        fetchImpl,
      );
      if (res.status === 404) {
        return null;
      }
      if (!res.ok) {
        throw new Error(
          `Error al descargar "${path}" desde Google Drive (HTTP ${res.status}).`,
        );
      }
      const raw = new Uint8Array(await res.arrayBuffer());
      const out = new Uint8Array(new ArrayBuffer(raw.byteLength));
      out.set(raw);
      return out;
    },

    async put(
      path: string,
      data: Uint8Array,
      contentType = 'application/octet-stream',
    ): Promise<void> {
      const { dir, name } = splitRelativePath(path);
      const parentId = dir ? await ensureSubfolderId(dir) : folderId;
      const existingId = await findFileId(parentId, name);

      if (existingId) {
        const owned = new Uint8Array(new ArrayBuffer(data.byteLength));
        owned.set(data);
        const res = await authorizedFetch(
          `${DRIVE_UPLOAD_API}/${encodeURIComponent(existingId)}?uploadType=media&supportsAllDrives=true`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': contentType },
            body: owned,
          },
          getAccessToken,
          fetchImpl,
        );
        if (!res.ok) {
          throw new Error(
            `Error al actualizar "${path}" en Google Drive (HTTP ${res.status}).`,
          );
        }
        return;
      }

      const { body, boundary } = buildMultipartBody(
        { name, parents: [parentId] },
        data,
        contentType,
      );
      const res = await authorizedFetch(
        `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name&supportsAllDrives=true`,
        {
          method: 'POST',
          headers: {
            'Content-Type': `multipart/related; boundary=${boundary}`,
          },
          body,
        },
        getAccessToken,
        fetchImpl,
      );
      if (!res.ok) {
        throw new Error(
          `Error al subir "${path}" a Google Drive (HTTP ${res.status}).`,
        );
      }
    },

    async delete(path: string): Promise<void> {
      const { dir, name } = splitRelativePath(path);
      const parentId = dir ? await findSubfolderId(dir) : folderId;
      if (!parentId) {
        return;
      }
      const fileId = await findFileId(parentId, name);
      if (!fileId) {
        return;
      }

      const res = await authorizedFetch(
        `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
        { method: 'DELETE' },
        getAccessToken,
        fetchImpl,
      );
      if (!res.ok && res.status !== 404) {
        throw new Error(
          `Error al eliminar "${path}" en Google Drive (HTTP ${res.status}).`,
        );
      }
    },
  };
}
