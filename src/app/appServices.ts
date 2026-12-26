import {
  createMemberService,
  type MemberService,
} from '../features/auth/memberService';
import {
  createHouseholdService,
  type HouseholdCryptoConfig,
  type HouseholdService,
} from '../features/household/householdService';
import { runMigrations } from '../infrastructure/db/migrations';
import { createWorkerSqliteClient } from '../infrastructure/db/sqliteClient';
import type { SqlExecutor } from '../infrastructure/db/types';

export interface AppServices {
  readonly db: SqlExecutor;
  readonly isPersistent: boolean;
  readonly householdService: HouseholdService;
  readonly memberService: MemberService;
}

export async function createAppServices(
  db: SqlExecutor,
  cryptoConfig?: HouseholdCryptoConfig,
): Promise<AppServices> {
  await runMigrations(db);
  return {
    db,
    isPersistent: db.isPersistent,
    householdService: createHouseholdService(db, cryptoConfig),
    memberService: createMemberService(db, {
      pinIterations: cryptoConfig?.pinIterations,
    }),
  };
}

let browserServicesPromise: Promise<AppServices> | null = null;

export function createBrowserAppServices(): Promise<AppServices> {
  if (!browserServicesPromise) {
    browserServicesPromise = createWorkerSqliteClient().then((db) =>
      createAppServices(db),
    );
  }
  return browserServicesPromise;
}
