import { createSyncEngine, type SyncEngineDeps } from './syncEngine';
import type {
  SyncConflict,
  SyncConflictChoice,
  SyncRunSummary,
} from './syncTypes';

export interface SyncService {
  syncNow(): Promise<SyncRunSummary>;
  hydrateFromRemote(masterPassphrase: string): Promise<void>;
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

export function createSyncService(deps: SyncEngineDeps): SyncService {
  return createSyncEngine(deps);
}
