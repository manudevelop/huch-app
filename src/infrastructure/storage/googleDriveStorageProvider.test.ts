import { describe, expect, it, vi } from 'vitest';
import {
  createGoogleDriveFolder,
  createGoogleDriveStorageProvider,
  extractDriveFolderId,
} from './googleDriveStorageProvider';

interface FakeDriveNode {
  id: string;
  name: string;
  parentId: string;
  mimeType: string;
  data: Uint8Array;
}

function createFakeDriveFetch(options: { failFirstWith401?: boolean } = {}) {
  let seq = 1;
  let failedOnce = false;
  const nodes = new Map<string, FakeDriveNode>();
  nodes.set('root-hh', {
    id: 'root-hh',
    name: 'HuchApp',
    parentId: 'drive-root',
    mimeType: 'application/vnd.google-apps.folder',
    data: new Uint8Array(),
  });

  function extractMultipart(body: Uint8Array | string): {
    metadata: { name: string; parents?: string[]; mimeType?: string };
    content: Uint8Array;
  } {
    const bytes =
      typeof body === 'string' ? new TextEncoder().encode(body) : body;
    const text = new TextDecoder().decode(bytes);
    const boundary = text.split('\r\n')[0];
    const parts = text.split(boundary).slice(1, -1);
    const metaJson = parts[0].split('\r\n\r\n')[1].trim();
    const metadata = JSON.parse(metaJson) as {
      name: string;
      parents?: string[];
      mimeType?: string;
    };

    // Locate binary payload after the second part's \r\n\r\n
    const firstHeaderEnd = text.indexOf('\r\n\r\n');
    const secondBoundaryStart = text.indexOf(boundary, firstHeaderEnd + 4);
    const secondHeaderEnd = text.indexOf('\r\n\r\n', secondBoundaryStart);
    const closingBoundary = `\r\n${boundary}--`;
    const closingIndex = text.lastIndexOf(closingBoundary);
    const content = bytes.slice(secondHeaderEnd + 4, closingIndex);
    return { metadata, content };
  }

  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.toString());
    const method = (init?.method ?? 'GET').toUpperCase();
    const authHeader =
      init?.headers instanceof Headers
        ? init.headers.get('Authorization')
        : (init?.headers as Record<string, string> | undefined)?.Authorization;

    if (options.failFirstWith401 && !failedOnce) {
      failedOnce = true;
      return new Response(JSON.stringify({ error: { code: 401 } }), {
        status: 401,
      });
    }
    if (!authHeader?.startsWith('Bearer ')) {
      return new Response('Unauthorized', { status: 401 });
    }

    // Create folder (JSON POST /drive/v3/files)
    if (
      method === 'POST' &&
      url.pathname === '/drive/v3/files' &&
      !url.searchParams.get('uploadType')
    ) {
      const meta = JSON.parse(String(init?.body)) as {
        name: string;
        mimeType: string;
        parents?: string[];
      };
      const id = `node-${seq++}`;
      nodes.set(id, {
        id,
        name: meta.name,
        parentId: meta.parents?.[0] ?? 'drive-root',
        mimeType: meta.mimeType,
        data: new Uint8Array(),
      });
      return new Response(JSON.stringify({ id, name: meta.name }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Multipart upload (POST /upload/drive/v3/files?uploadType=multipart)
    if (
      method === 'POST' &&
      url.pathname === '/upload/drive/v3/files' &&
      url.searchParams.get('uploadType') === 'multipart'
    ) {
      const bodyBytes =
        init?.body instanceof Uint8Array
          ? init.body
          : init?.body instanceof ArrayBuffer
            ? new Uint8Array(init.body)
            : new TextEncoder().encode(String(init?.body ?? ''));
      const { metadata, content } = extractMultipart(bodyBytes);
      const id = `file-${seq++}`;
      nodes.set(id, {
        id,
        name: metadata.name,
        parentId: metadata.parents?.[0] ?? 'root-hh',
        mimeType: metadata.mimeType ?? 'application/octet-stream',
        data: new Uint8Array(content),
      });
      return new Response(JSON.stringify({ id, name: metadata.name }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Media PATCH update (/upload/drive/v3/files/{id}?uploadType=media)
    const patchMatch = url.pathname.match(/^\/upload\/drive\/v3\/files\/([^/]+)$/);
    if (method === 'PATCH' && patchMatch) {
      const id = patchMatch[1];
      const existing = nodes.get(id);
      if (!existing) return new Response('Not Found', { status: 404 });
      const bodyBytes =
        init?.body instanceof Uint8Array
          ? init.body
          : init?.body instanceof ArrayBuffer
            ? new Uint8Array(init.body)
            : new TextEncoder().encode(String(init?.body ?? ''));
      existing.data = new Uint8Array(bodyBytes);
      return new Response(JSON.stringify({ id, name: existing.name }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // GET file media (/drive/v3/files/{id}?alt=media)
    const fileMatch = url.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/);
    if (method === 'GET' && fileMatch && url.searchParams.get('alt') === 'media') {
      const existing = nodes.get(fileMatch[1]);
      if (!existing) return new Response('Not Found', { status: 404 });
      return new Response(existing.data.slice(), { status: 200 });
    }

    // DELETE file (/drive/v3/files/{id})
    if (method === 'DELETE' && fileMatch) {
      nodes.delete(fileMatch[1]);
      return new Response(null, { status: 204 });
    }

    // LIST files (/drive/v3/files) with pagination (pageSize=1 for testing nextPageToken when multiple)
    if (method === 'GET' && url.pathname === '/drive/v3/files') {
      const q = url.searchParams.get('q') ?? '';
      const parentMatch = q.match(/'([^']+)' in parents/);
      const nameMatch = q.match(/name = '([^']+)'/);
      const wantFolder = q.includes("mimeType = 'application/vnd.google-apps.folder'");
      const excludeFolder = q.includes("mimeType != 'application/vnd.google-apps.folder'");

      const matched = Array.from(nodes.values()).filter((n) => {
        if (parentMatch && n.parentId !== parentMatch[1]) return false;
        if (nameMatch && n.name !== nameMatch[1]) return false;
        if (wantFolder && n.mimeType !== 'application/vnd.google-apps.folder') return false;
        if (excludeFolder && n.mimeType === 'application/vnd.google-apps.folder') return false;
        return true;
      });

      const pageToken = url.searchParams.get('pageToken');
      const startIndex = pageToken ? Number(pageToken) : 0;
      const pageItems = matched.slice(startIndex, startIndex + 2);
      const nextPageToken =
        startIndex + 2 < matched.length ? String(startIndex + 2) : undefined;

      return new Response(
        JSON.stringify({
          files: pageItems.map((n) => ({
            id: n.id,
            name: n.name,
            mimeType: n.mimeType,
          })),
          nextPageToken,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    return new Response(`Unhandled ${method} ${url.toString()}`, { status: 500 });
  });

  return { fetchMock, nodes };
}

describe('googleDriveStorageProvider', () => {
  it('extrae el folderId tanto de enlaces completos de Google Drive como de IDs directos', () => {
    expect(
      extractDriveFolderId(
        'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz?usp=sharing',
      ),
    ).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz');
    expect(
      extractDriveFolderId(
        'https://drive.google.com/drive/u/0/folders/12345_abc-XYZ',
      ),
    ).toBe('12345_abc-XYZ');
    expect(extractDriveFolderId('  1FolderDirectId_99  ')).toBe(
      '1FolderDirectId_99',
    );
    expect(() => extractDriveFolderId('   ')).toThrow(/carpeta/i);
  });

  it('crea carpetas, subcarpetas, sube/actualiza/lista paginado/lee y borra archivos cumpliendo StorageProvider', async () => {
    const { fetchMock } = createFakeDriveFetch();
    const getAccessToken = vi.fn().mockResolvedValue('tok-1');

    const created = await createGoogleDriveFolder({
      name: 'HuchApp Hogar',
      getAccessToken,
      fetchImpl: fetchMock,
    });
    expect(created.folderName).toBe('HuchApp Hogar');
    expect(created.folderId).toBeTruthy();

    const provider = createGoogleDriveStorageProvider({
      folderId: created.folderId,
      getAccessToken,
      fetchImpl: fetchMock,
    });

    // Subir manifest.json y actualizarlo mediante PATCH
    const manifestV1 = new TextEncoder().encode('{"v":1}');
    const manifestV2 = new TextEncoder().encode('{"v":2}');
    await provider.put('manifest.json', manifestV1, 'application/json');
    await provider.put('manifest.json', manifestV2, 'application/json');
    expect(new TextDecoder().decode((await provider.get('manifest.json'))!)).toBe(
      '{"v":2}',
    );

    // Subir 3 deltas en changes/ (fuerza paginación nextPageToken)
    const bin1 = new Uint8Array([1, 2, 3, 255, 0, 128]);
    await provider.put('changes/300_devA_0003.enc', bin1);
    await provider.put('changes/100_devA_0001.enc', new Uint8Array([9, 8]));
    await provider.put('changes/200_devB_0001.enc', new Uint8Array([7, 6]));

    expect(await provider.list('changes/')).toEqual([
      'changes/100_devA_0001.enc',
      'changes/200_devB_0001.enc',
      'changes/300_devA_0003.enc',
    ]);
    expect(await provider.get('changes/300_devA_0003.enc')).toEqual(bin1);

    // Eliminar archivo y comprobar que desaparece
    await provider.delete('changes/200_devB_0001.enc');
    expect(await provider.get('changes/200_devB_0001.enc')).toBeNull();
    expect(await provider.list('changes/')).toEqual([
      'changes/100_devA_0001.enc',
      'changes/300_devA_0003.enc',
    ]);
  });

  it('reintenta automáticamente una vez tras HTTP 401 forzando la renovación del token', async () => {
    const { fetchMock } = createFakeDriveFetch({ failFirstWith401: true });
    const getAccessToken = vi
      .fn<(opts?: { forceRefresh?: boolean }) => Promise<string>>()
      .mockImplementation(async (opts) =>
        opts?.forceRefresh ? 'tok-fresh' : 'tok-stale',
      );

    const provider = createGoogleDriveStorageProvider({
      folderId: 'root-hh',
      getAccessToken,
      fetchImpl: fetchMock,
    });

    await provider.put('manifest.json', new TextEncoder().encode('{}'));
    expect(getAccessToken).toHaveBeenCalledWith({ forceRefresh: true });
    expect(new TextDecoder().decode((await provider.get('manifest.json'))!)).toBe('{}');
  });
});
