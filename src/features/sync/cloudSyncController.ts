import type { KeyVault } from '../../infrastructure/crypto/keyVault';
import type { SqlExecutor } from '../../infrastructure/db/types';
import {
  createGoogleDriveFolder,
  createGoogleDriveStorageProvider,
  extractDriveFolderId,
  type AccessTokenGetter,
} from '../../infrastructure/storage/googleDriveStorageProvider';
import type { ReceiptBlobStore } from '../../infrastructure/storage/receiptBlobStore';
import type { StorageProvider } from '../../infrastructure/storage/storageProvider';
import {
  createDriveAuthClient,
  type DriveAuthClient,
} from './driveAuthClient';
import {
  createMemoryDriveSessionStore,
  type DriveSessionStore,
} from './driveSessionStore';
import { createSyncService, type SyncService } from './syncService';
import { listVisibleSyncConflicts } from './syncRepository';
import type {
  SyncConflict,
  SyncConflictChoice,
  SyncRunSummary,
} from './syncTypes';

export type DriveConnectionStatus =
  | 'disconnected'
  | 'oauth_connected_no_folder'
  | 'connected';

export interface DriveConnectionState {
  status: DriveConnectionStatus;
  isOAuthConfigured: boolean;
  folderId: string | null;
  folderName: string | null;
  autoSyncOnOnline: boolean;
  lastSyncedAt: string | null;
}

export interface CloudSyncController {
  getState(): DriveConnectionState;
  buildConnectUrl(redirectUri: string): Promise<string>;
  handleOAuthCallback(search: string): Promise<boolean>;
  createHouseholdFolder(name: string): Promise<DriveConnectionState>;
  linkHouseholdFolder(folderIdOrUrl: string, folderName?: string): DriveConnectionState;
  setAutoSyncOnOnline(enabled: boolean): DriveConnectionState;
  disconnect(): DriveConnectionState;
  syncNow(): Promise<SyncRunSummary>;
  hydrateExistingHousehold(masterPassphrase: string): Promise<void>;
  downloadReceiptBlob(receiptId: string): Promise<Uint8Array | null>;
  listVisibleConflicts(
    householdId: string,
    viewerUserId: string,
  ): Promise<SyncConflict[]>;
  resolveConflict(
    conflictId: string,
    choice: SyncConflictChoice,
    viewerUserId: string,
  ): Promise<void>;
}

export interface CloudSyncControllerDeps {
  db: SqlExecutor;
  blobStore: ReceiptBlobStore;
  keyVault: KeyVault;
  getMasterKey: () => Promise<CryptoKey | null>;
  sessionStore?: DriveSessionStore;
  authClient?: DriveAuthClient;
  staticStorageProvider?: StorageProvider;
  storageProviderFactory?: (
    folderId: string,
    getAccessToken: AccessTokenGetter,
  ) => StorageProvider;
  createFolderImpl?: (options: {
    name: string;
    getAccessToken: AccessTokenGetter;
  }) => Promise<{ folderId: string; folderName: string }>;
  snapshotThreshold?: number;
}

export function createCloudSyncController({
  db,
  blobStore,
  keyVault,
  getMasterKey,
  sessionStore = createMemoryDriveSessionStore(),
  authClient = createDriveAuthClient({ sessionStore }),
  staticStorageProvider,
  storageProviderFactory = (folderId, getAccessToken) =>
    createGoogleDriveStorageProvider({ folderId, getAccessToken }),
  createFolderImpl = createGoogleDriveFolder,
  snapshotThreshold,
}: CloudSyncControllerDeps): CloudSyncController {
  let cachedFolderId: string | null = null;
  let cachedProvider: StorageProvider | null = null;
  let cachedSyncService: SyncService | null = null;

  function clearCache() {
    cachedFolderId = null;
    cachedProvider = null;
    cachedSyncService = null;
  }

  function getActiveStorageProvider(): StorageProvider | null {
    if (staticStorageProvider) {
      return staticStorageProvider;
    }
    const session = sessionStore.load();
    if (!session || !session.folderId) {
      return null;
    }
    if (cachedProvider && cachedFolderId === session.folderId) {
      return cachedProvider;
    }
    cachedFolderId = session.folderId;
    cachedProvider = storageProviderFactory(session.folderId, (opts) =>
      authClient.getValidAccessToken(opts),
    );
    cachedSyncService = null;
    return cachedProvider;
  }

  function requireSyncService(): SyncService {
    const provider = getActiveStorageProvider();
    if (!provider) {
      throw new Error(
        'Conecta Google Drive y selecciona la carpeta del hogar antes de sincronizar.',
      );
    }
    if (!cachedSyncService) {
      cachedSyncService = createSyncService({
        db,
        storageProvider: provider,
        blobStore,
        keyVault,
        getMasterKey,
        snapshotThreshold,
      });
    }
    return cachedSyncService;
  }

  function getState(): DriveConnectionState {
    if (staticStorageProvider) {
      return {
        status: 'connected',
        isOAuthConfigured: true,
        folderId: 'static-storage',
        folderName: 'Almacenamiento configurado',
        autoSyncOnOnline: true,
        lastSyncedAt: sessionStore.load()?.lastSyncedAt ?? null,
      };
    }

    const session = sessionStore.load();
    if (!session) {
      return {
        status: 'disconnected',
        isOAuthConfigured: authClient.isConfigured(),
        folderId: null,
        folderName: null,
        autoSyncOnOnline: true,
        lastSyncedAt: null,
      };
    }

    return {
      status: session.folderId ? 'connected' : 'oauth_connected_no_folder',
      isOAuthConfigured: authClient.isConfigured(),
      folderId: session.folderId,
      folderName: session.folderName,
      autoSyncOnOnline: session.autoSyncOnOnline,
      lastSyncedAt: session.lastSyncedAt,
    };
  }

  return {
    getState,

    async buildConnectUrl(redirectUri: string): Promise<string> {
      return authClient.buildAuthorizationUrl(redirectUri);
    },

    async handleOAuthCallback(search: string): Promise<boolean> {
      const result = await authClient.handleCallback(search);
      if (result.handled) {
        clearCache();
      }
      return result.handled;
    },

    async createHouseholdFolder(name: string): Promise<DriveConnectionState> {
      const session = sessionStore.load();
      if (!session) {
        throw new Error('Conecta primero tu cuenta de Google Drive.');
      }
      const created = await createFolderImpl({
        name,
        getAccessToken: (opts) => authClient.getValidAccessToken(opts),
      });
      sessionStore.save({
        ...session,
        folderId: created.folderId,
        folderName: created.folderName,
      });
      clearCache();
      return getState();
    },

    linkHouseholdFolder(
      folderIdOrUrl: string,
      folderName?: string,
    ): DriveConnectionState {
      const session = sessionStore.load();
      if (!session) {
        throw new Error('Conecta primero tu cuenta de Google Drive.');
      }
      const folderId = extractDriveFolderId(folderIdOrUrl);
      sessionStore.save({
        ...session,
        folderId,
        folderName: folderName?.trim() || null,
      });
      clearCache();
      return getState();
    },

    setAutoSyncOnOnline(enabled: boolean): DriveConnectionState {
      const session = sessionStore.load();
      if (session) {
        sessionStore.save({
          ...session,
          autoSyncOnOnline: enabled,
        });
      }
      return getState();
    },

    disconnect(): DriveConnectionState {
      sessionStore.clear();
      clearCache();
      return getState();
    },

    async syncNow(): Promise<SyncRunSummary> {
      const syncService = requireSyncService();
      const summary = await syncService.syncNow();
      const session = sessionStore.load();
      if (session) {
        sessionStore.save({
          ...session,
          lastSyncedAt: new Date().toISOString(),
        });
      }
      return summary;
    },

    async hydrateExistingHousehold(masterPassphrase: string): Promise<void> {
      const syncService = requireSyncService();
      await syncService.hydrateFromRemote(masterPassphrase);
      const session = sessionStore.load();
      if (session) {
        sessionStore.save({
          ...session,
          lastSyncedAt: new Date().toISOString(),
        });
      }
    },

    async downloadReceiptBlob(receiptId: string): Promise<Uint8Array | null> {
      const provider = getActiveStorageProvider();
      if (!provider) {
        return null;
      }
      return provider.get(`receipts/${receiptId}.enc`);
    },

    async listVisibleConflicts(
      householdId: string,
      viewerUserId: string,
    ): Promise<SyncConflict[]> {
      return listVisibleSyncConflicts(db, householdId, viewerUserId);
    },

    async resolveConflict(
      conflictId: string,
      choice: SyncConflictChoice,
      viewerUserId: string,
    ): Promise<void> {
      const provider = getActiveStorageProvider();
      if (provider) {
        const syncService = requireSyncService();
        await syncService.resolveConflict(conflictId, choice, viewerUserId);
        return;
      }
      // Si el usuario desconectó Drive pero aún tiene conflictos locales abiertos,
      // permitir resolverlos usando un SyncService temporal sin salida de red.
      const fallbackSync = createSyncService({
        db,
        storageProvider: {
          async list() {
            return [];
          },
          async get() {
            return null;
          },
          async put() {},
          async delete() {},
        },
        blobStore,
        keyVault,
        getMasterKey,
      });
      await fallbackSync.resolveConflict(conflictId, choice, viewerUserId);
    },
  };
}
