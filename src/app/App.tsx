import { useCallback, useEffect, useState } from 'react';
import type { Account } from '../features/accounts/accountRepository';
import {
  AccountsPanel,
  type CreateAccountFormPayload,
  type UpdateAccountFormPayload,
} from '../features/accounts/AccountsPanel';
import { MembersPanel } from '../features/auth/MembersPanel';
import type { Member } from '../features/auth/memberRepository';
import { PinLoginView } from '../features/auth/PinLoginView';
import { ImportBackupCard } from '../features/backup/ImportBackupCard';
import { LocalBackupCard } from '../features/backup/LocalBackupCard';
import type { BudgetProgress } from '../features/budgets/budgetService';
import {
  BudgetsPanel,
  type CreateBudgetFormPayload,
  type UpdateBudgetFormPayload,
} from '../features/budgets/BudgetsPanel';
import type { Category } from '../features/categories/categoryRepository';
import {
  CategoriesPanel,
  type CreateCategoryFormPayload,
} from '../features/categories/CategoriesPanel';
import { HouseholdSettingsCard } from '../features/household/HouseholdSettingsCard';
import { HouseholdSetupForm } from '../features/household/HouseholdSetupForm';
import type { Household } from '../features/household/householdRepository';
import type { SetupHouseholdInput } from '../features/household/householdService';
import { blobToUint8Array } from '../features/receipts/imageCompressor';
import { MasterKeyLockedError } from '../features/receipts/receiptService';
import type { VisibleScheduledRule } from '../features/scheduled/scheduledRepository';
import type { PendingOccurrence } from '../features/scheduled/scheduledService';
import {
  ScheduledPanel,
  type ConfirmPendingFormPayload,
  type CreateScheduledRuleFormPayload,
  type UpdateScheduledRuleFormPayload,
} from '../features/scheduled/ScheduledPanel';
import type { DriveConnectionState } from '../features/sync/cloudSyncController';
import { DriveSyncCard } from '../features/sync/DriveSyncCard';
import { JoinHouseholdDriveCard } from '../features/sync/JoinHouseholdDriveCard';
import { SyncConflictsModal } from '../features/sync/SyncConflictsModal';
import type {
  SyncConflict,
  SyncConflictChoice,
  SyncRunSummary,
} from '../features/sync/syncTypes';
import type { VisibleTransaction } from '../features/transactions/transactionRepository';
import type { TransactionFilters } from '../features/transactions/transactionService';
import {
  TransactionsPanel,
  type CreateTransactionFormPayload,
  type UpdateTransactionFormPayload,
} from '../features/transactions/TransactionsPanel';
import { ConnectivityBadge } from '../shared/connectivity/ConnectivityBadge';
import { isOpfsLockedError } from '../infrastructure/db/opfsInit';
import {
  createBrowserAppServices,
  resetBrowserAppServices,
  type AppServices,
} from './appServices';

export interface AppProps {
  servicesFactory?: () => Promise<AppServices>;
  navigateToUrl?: (url: string) => void;
}

type AppTab =
  | 'transactions'
  | 'pending'
  | 'budgets'
  | 'accounts'
  | 'categories'
  | 'household';

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function defaultNavigateToUrl(url: string): void {
  window.location.assign(url);
}

export function App({
  servicesFactory = createBrowserAppServices,
  navigateToUrl = defaultNavigateToUrl,
}: AppProps) {
  const [services, setServices] = useState<AppServices | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [initErrorIsOpfsLock, setInitErrorIsOpfsLock] = useState(false);
  const [bootAttempt, setBootAttempt] = useState(0);
  const [household, setHousehold] = useState<Household | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [activeUser, setActiveUser] = useState<Member | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('transactions');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<VisibleTransaction[]>([]);
  const [txFilters, setTxFilters] = useState<TransactionFilters>({});
  const [scheduledRules, setScheduledRules] = useState<VisibleScheduledRule[]>([]);
  const [pendingOccurrences, setPendingOccurrences] = useState<PendingOccurrence[]>([]);
  const [pendingHorizonDays, setPendingHorizonDays] = useState(30);
  const [budgets, setBudgets] = useState<BudgetProgress[]>([]);
  const [budgetReferenceDate, setBudgetReferenceDate] = useState(getTodayIso);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [conflictsModalOpen, setConflictsModalOpen] = useState(false);
  const [driveState, setDriveState] = useState<DriveConnectionState>({
    status: 'disconnected',
    isOAuthConfigured: false,
    folderId: null,
    folderName: null,
    autoSyncOnOnline: true,
    lastSyncedAt: null,
  });
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);
  const [onboardingMode, setOnboardingMode] = useState<
    'create' | 'restore' | 'join'
  >('create');
  const [masterKeyUnlocked, setMasterKeyUnlocked] = useState(true);
  const [loading, setLoading] = useState(true);

  const loadBaseState = useCallback(async (svc: AppServices) => {
    const [loadedHousehold, loadedMembers, unlocked] = await Promise.all([
      svc.householdService.getHousehold(),
      svc.memberService.listActiveMembers(),
      svc.householdService.hasUnlockedMasterKey(),
    ]);
    setHousehold(loadedHousehold);
    setMembers(loadedMembers);
    setMasterKeyUnlocked(loadedHousehold ? unlocked : true);
    setDriveState(svc.cloudSync.getState());
  }, []);

  const loadUserScopedData = useCallback(
    async (
      svc: AppServices,
      householdId: string,
      viewerUserId: string,
      filters: TransactionFilters = {},
      horizonDays = 30,
      budgetRefDate = getTodayIso(),
    ) => {
      await svc.categoryService.ensureDefaultCategories(householdId);
      const [
        loadedAccounts,
        loadedCategories,
        loadedTransactions,
        loadedBalances,
        loadedRules,
        loadedPending,
        loadedBudgets,
        loadedConflicts,
      ] = await Promise.all([
        svc.accountService.listVisibleAccounts(householdId, viewerUserId, {
          includeArchived: true,
        }),
        svc.categoryService.listCategories(householdId, { includeArchived: true }),
        svc.transactionService.listVisibleTransactions(
          householdId,
          viewerUserId,
          filters,
        ),
        svc.transactionService.getVisibleAccountBalances(householdId, viewerUserId),
        svc.scheduledService.listVisibleRules(householdId, viewerUserId),
        svc.scheduledService.listPendingOccurrences(householdId, viewerUserId, {
          horizonDays,
        }),
        svc.budgetService.listVisibleBudgets(householdId, viewerUserId, {
          referenceDate: budgetRefDate,
        }),
        svc.cloudSync.listVisibleConflicts(householdId, viewerUserId),
      ]);
      setAccounts(loadedAccounts);
      setCategories(loadedCategories);
      setTransactions(loadedTransactions);
      setBalances(loadedBalances);
      setScheduledRules(loadedRules);
      setPendingOccurrences(loadedPending);
      setBudgets(loadedBudgets);
      setConflicts(loadedConflicts);
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      setLoading(true);
      setInitError(null);
      setInitErrorIsOpfsLock(false);
      try {
        const svc = await servicesFactory();
        if (cancelled) {
          return;
        }
        setServices(svc);

        if (typeof window !== 'undefined' && window.location.search) {
          try {
            const handled = await svc.cloudSync.handleOAuthCallback(
              window.location.search,
            );
            if (handled) {
              const cleanUrl = `${window.location.origin}${window.location.pathname}${window.location.hash}`;
              window.history.replaceState({}, '', cleanUrl);
              setOauthNotice('Google Drive conectado correctamente en este dispositivo.');
            }
          } catch (oauthErr) {
            const cleanUrl = `${window.location.origin}${window.location.pathname}${window.location.hash}`;
            window.history.replaceState({}, '', cleanUrl);
            setOauthNotice(
              oauthErr instanceof Error
                ? oauthErr.message
                : 'No se pudo completar la autorización de Google Drive.',
            );
          }
        }

        await loadBaseState(svc);
        if (svc.cloudSync.getState().status === 'oauth_connected_no_folder') {
          setOnboardingMode('join');
        }
      } catch (err) {
        if (!cancelled) {
          setInitErrorIsOpfsLock(isOpfsLockedError(err));
          setInitError(
            err instanceof Error
              ? err.message
              : 'No se pudo inicializar la base de datos local.',
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void boot();
    return () => {
      cancelled = true;
    };
  }, [servicesFactory, loadBaseState, bootAttempt]);

  useEffect(() => {
    if (!services || typeof window === 'undefined') {
      return;
    }

    function handlePageHide() {
      if (servicesFactory === createBrowserAppServices) {
        resetBrowserAppServices();
      }
      void services!.db.close();
    }

    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [services, servicesFactory]);

  function handleRetryInit() {
    if (servicesFactory === createBrowserAppServices) {
      resetBrowserAppServices();
    }
    setBootAttempt((prev) => prev + 1);
  }

  function lockSession() {
    setActiveUser(null);
    setAccounts([]);
    setBalances({});
    setTransactions([]);
    setScheduledRules([]);
    setPendingOccurrences([]);
    setPendingHorizonDays(30);
    setBudgets([]);
    setBudgetReferenceDate(getTodayIso());
    setConflicts([]);
    setConflictsModalOpen(false);
    setTxFilters({});
    setActiveTab('transactions');
  }

  async function handleSetupHousehold(input: SetupHouseholdInput) {
    if (!services) return;
    const result = await services.householdService.setupHousehold(input);
    setHousehold(result.household);
    setMembers([result.firstMember]);
    setMasterKeyUnlocked(true);
    setTxFilters({});
    await loadUserScopedData(services, result.household.id, result.firstMember.id, {});
    setActiveUser(result.firstMember);
    setActiveTab('transactions');
  }

  async function handleAuthenticate(memberId: string, pin: string): Promise<boolean> {
    if (!services || !household) return false;
    const member = await services.memberService.authenticateWithPin(memberId, pin);
    if (!member) {
      return false;
    }
    setTxFilters({});
    await loadUserScopedData(services, household.id, member.id, {});
    setActiveUser(member);
    setActiveTab('transactions');
    return true;
  }

  async function handleRenameHousehold(newName: string) {
    if (!services) return;
    const updated = await services.householdService.updateHouseholdName(newName);
    setHousehold(updated);
  }

  async function handleAddMember(name: string, pin: string) {
    if (!services || !household) return;
    await services.memberService.addMember({
      householdId: household.id,
      name,
      pin,
    });
    const refreshed = await services.memberService.listActiveMembers();
    setMembers(refreshed);
  }

  async function handleRenameMember(memberId: string, newName: string) {
    if (!services) return;
    const updated = await services.memberService.renameMember(memberId, newName);
    const refreshed = await services.memberService.listActiveMembers();
    setMembers(refreshed);
    if (activeUser?.id === memberId) {
      setActiveUser(updated);
    }
  }

  async function handleChangeOwnPin(currentPin: string, newPin: string) {
    if (!services || !activeUser) return;
    await services.memberService.changeOwnPin(activeUser.id, currentPin, newPin);
  }

  async function handleResetMemberPin(memberId: string, newPin: string) {
    if (!services) return;
    await services.memberService.resetMemberPin(memberId, newPin);
  }

  async function handleDeactivateMember(memberId: string) {
    if (!services) return;
    await services.memberService.deactivateMember(memberId);
    const refreshed = await services.memberService.listActiveMembers();
    setMembers(refreshed);
    if (activeUser?.id === memberId) {
      lockSession();
    }
  }

  async function refreshAccountsAndLedger(
    filtersOverride?: TransactionFilters,
    horizonOverride?: number,
    budgetRefDateOverride?: string,
  ) {
    if (!services || !household || !activeUser) return;
    const activeFilters = filtersOverride ?? txFilters;
    const activeHorizon = horizonOverride ?? pendingHorizonDays;
    const activeBudgetDate = budgetRefDateOverride ?? budgetReferenceDate;
    const [
      list,
      loadedTransactions,
      loadedBalances,
      loadedRules,
      loadedPending,
      loadedBudgets,
      loadedConflicts,
    ] = await Promise.all([
      services.accountService.listVisibleAccounts(household.id, activeUser.id, {
        includeArchived: true,
      }),
      services.transactionService.listVisibleTransactions(
        household.id,
        activeUser.id,
        activeFilters,
      ),
      services.transactionService.getVisibleAccountBalances(
        household.id,
        activeUser.id,
      ),
      services.scheduledService.listVisibleRules(household.id, activeUser.id),
      services.scheduledService.listPendingOccurrences(
        household.id,
        activeUser.id,
        { horizonDays: activeHorizon },
      ),
      services.budgetService.listVisibleBudgets(household.id, activeUser.id, {
        referenceDate: activeBudgetDate,
      }),
      services.cloudSync.listVisibleConflicts(household.id, activeUser.id),
    ]);
    setAccounts(list);
    setTransactions(loadedTransactions);
    setBalances(loadedBalances);
    setScheduledRules(loadedRules);
    setPendingOccurrences(loadedPending);
    setBudgets(loadedBudgets);
    setConflicts(loadedConflicts);
  }

  async function handleResolveConflict(
    conflictId: string,
    choice: SyncConflictChoice,
  ) {
    if (!services || !activeUser) return;
    await services.cloudSync.resolveConflict(conflictId, choice, activeUser.id);
    await refreshAccountsAndLedger();
  }

  async function handleStartDriveConnect() {
    if (!services || typeof window === 'undefined') return;
    const redirectUri = `${window.location.origin}${window.location.pathname}`;
    const authUrl = await services.cloudSync.buildConnectUrl(redirectUri);
    if (servicesFactory === createBrowserAppServices) {
      resetBrowserAppServices();
    }
    await services.db.close();
    navigateToUrl(authUrl);
  }

  async function handleCreateDriveFolder(folderName: string) {
    if (!services) return;
    const nextState = await services.cloudSync.createHouseholdFolder(folderName);
    setDriveState(nextState);
  }

  function handleLinkDriveFolder(folderIdOrUrl: string) {
    if (!services) return;
    const nextState = services.cloudSync.linkHouseholdFolder(folderIdOrUrl);
    setDriveState(nextState);
  }

  function handleToggleDriveAutoSync(enabled: boolean) {
    if (!services) return;
    const nextState = services.cloudSync.setAutoSyncOnOnline(enabled);
    setDriveState(nextState);
  }

  function handleDisconnectDrive() {
    if (!services) return;
    const nextState = services.cloudSync.disconnect();
    setDriveState(nextState);
  }

  async function handleSyncNow(): Promise<SyncRunSummary> {
    if (!services) {
      throw new Error('Los servicios de la aplicación aún no están listos.');
    }
    try {
      const summary = await services.cloudSync.syncNow();
      setDriveState(services.cloudSync.getState());
      await loadBaseState(services);
      await refreshAccountsAndLedger();
      return summary;
    } catch (err) {
      if (err instanceof MasterKeyLockedError) {
        setMasterKeyUnlocked(false);
      }
      throw err;
    }
  }

  async function handleJoinHouseholdFromDrive(
    folderIdOrUrl: string,
    masterPassphrase: string,
  ) {
    if (!services) return;
    const linked = services.cloudSync.linkHouseholdFolder(folderIdOrUrl);
    setDriveState(linked);
    await services.cloudSync.hydrateExistingHousehold(masterPassphrase);
    await loadBaseState(services);
  }

  async function handleDownloadBackup() {
    if (!services) {
      throw new Error('Los servicios de la aplicación aún no están listos.');
    }
    try {
      const result = await services.backupService.exportBackup();
      if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
        const blob = new Blob([result.bytes], { type: 'application/json' });
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = result.filename;
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        URL.revokeObjectURL(objectUrl);
      }
    } catch (err) {
      if (err instanceof MasterKeyLockedError) {
        setMasterKeyUnlocked(false);
      }
      throw err;
    }
  }

  async function handleRestoreBackup(file: File, masterPassphrase: string) {
    if (!services) {
      throw new Error('Los servicios de la aplicación aún no están listos.');
    }
    const bytes = await blobToUint8Array(file);
    await services.backupService.restoreBackup(bytes, masterPassphrase);
    lockSession();
    await loadBaseState(services);
  }

  useEffect(() => {
    if (
      !services ||
      !household ||
      !activeUser ||
      !masterKeyUnlocked ||
      driveState.status !== 'connected' ||
      !driveState.autoSyncOnOnline
    ) {
      return;
    }

    let syncing = false;
    function handleOnline() {
      if (syncing || !services) return;
      syncing = true;
      void services.cloudSync
        .syncNow()
        .then(async () => {
          setDriveState(services.cloudSync.getState());
          await loadBaseState(services);
          await loadUserScopedData(
            services,
            household!.id,
            activeUser!.id,
            txFilters,
            pendingHorizonDays,
            budgetReferenceDate,
          );
        })
        .catch(() => {
          // Falla silenciosamente si la red aún no está estable; el usuario puede reintentar en Hogar.
        })
        .finally(() => {
          syncing = false;
        });
    }

    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, [
    services,
    household,
    activeUser,
    masterKeyUnlocked,
    driveState.status,
    driveState.autoSyncOnOnline,
    loadBaseState,
    loadUserScopedData,
    txFilters,
    pendingHorizonDays,
    budgetReferenceDate,
  ]);

  async function handleCreateAccount(payload: CreateAccountFormPayload) {
    if (!services || !household || !activeUser) return;
    await services.accountService.createAccount({
      householdId: household.id,
      creatorUserId: activeUser.id,
      ...payload,
    });
    await refreshAccountsAndLedger();
  }

  async function handleUpdateAccount(payload: UpdateAccountFormPayload) {
    if (!services || !activeUser) return;
    await services.accountService.updateAccount({
      viewerUserId: activeUser.id,
      ...payload,
    });
    await refreshAccountsAndLedger();
  }

  async function handleArchiveAccount(accountId: string) {
    if (!services || !activeUser) return;
    await services.accountService.archiveAccount(accountId, activeUser.id);
    await refreshAccountsAndLedger();
  }

  async function handleRestoreAccount(accountId: string) {
    if (!services || !activeUser) return;
    await services.accountService.restoreAccount(accountId, activeUser.id);
    await refreshAccountsAndLedger();
  }

  async function refreshCategories() {
    if (!services || !household) return;
    const list = await services.categoryService.listCategories(household.id, {
      includeArchived: true,
    });
    setCategories(list);
  }

  async function handleCreateCategory(payload: CreateCategoryFormPayload) {
    if (!services || !household) return;
    await services.categoryService.createCategory({
      householdId: household.id,
      ...payload,
    });
    await refreshCategories();
  }

  async function handleRenameCategory(categoryId: string, newName: string) {
    if (!services) return;
    await services.categoryService.renameCategory(categoryId, newName);
    await refreshCategories();
    await refreshAccountsAndLedger();
  }

  async function handleArchiveCategory(categoryId: string) {
    if (!services) return;
    await services.categoryService.archiveCategory(categoryId);
    await refreshCategories();
  }

  async function handleRestoreCategory(categoryId: string) {
    if (!services) return;
    await services.categoryService.restoreCategory(categoryId);
    await refreshCategories();
  }

  function handleFiltersChange(nextFilters: TransactionFilters) {
    setTxFilters(nextFilters);
    void refreshAccountsAndLedger(nextFilters);
  }

  async function handleCreateTransaction(payload: CreateTransactionFormPayload) {
    if (!services || !household || !activeUser) return;
    const { receiptFile, ...txPayload } = payload;
    const created = await services.transactionService.createTransaction({
      householdId: household.id,
      actorUserId: activeUser.id,
      ...txPayload,
    });
    try {
      if (receiptFile) {
        await services.receiptService.attachReceipt({
          transactionId: created.id,
          actorUserId: activeUser.id,
          file: receiptFile,
        });
      }
    } catch (err) {
      if (err instanceof MasterKeyLockedError) {
        setMasterKeyUnlocked(false);
      }
      await refreshAccountsAndLedger();
      throw err;
    }
    await refreshAccountsAndLedger();
  }

  async function handleAttachReceipt(transactionId: string, file: File) {
    if (!services || !activeUser) return;
    try {
      await services.receiptService.attachReceipt({
        transactionId,
        actorUserId: activeUser.id,
        file,
      });
    } catch (err) {
      if (err instanceof MasterKeyLockedError) {
        setMasterKeyUnlocked(false);
      }
      throw err;
    }
    await refreshAccountsAndLedger();
  }

  const handleLoadReceipt = useCallback(
    async (receiptId: string) => {
      if (!services || !activeUser) {
        throw new Error('No hay sesión activa.');
      }
      try {
        return await services.receiptService.getReceiptImage(
          receiptId,
          activeUser.id,
        );
      } catch (err) {
        if (err instanceof MasterKeyLockedError) {
          setMasterKeyUnlocked(false);
        }
        throw err;
      }
    },
    [services, activeUser],
  );

  async function handleDeleteReceipt(receiptId: string) {
    if (!services || !activeUser) return;
    await services.receiptService.deleteReceipt(receiptId, activeUser.id);
    await refreshAccountsAndLedger();
  }

  async function handleUnlockMasterKey(passphrase: string): Promise<boolean> {
    if (!services) return false;
    const unlocked = await services.householdService.unlockMasterKey(passphrase);
    if (unlocked) {
      setMasterKeyUnlocked(true);
    }
    return unlocked;
  }

  function handleHorizonDaysChange(days: number) {
    setPendingHorizonDays(days);
    void refreshAccountsAndLedger(undefined, days);
  }

  async function handleCreateScheduledRule(
    payload: CreateScheduledRuleFormPayload,
  ) {
    if (!services || !household || !activeUser) return;
    await services.scheduledService.createRule({
      householdId: household.id,
      actorUserId: activeUser.id,
      ...payload,
    });
    await refreshAccountsAndLedger();
  }

  async function handleUpdateScheduledRule(
    payload: UpdateScheduledRuleFormPayload,
  ) {
    if (!services || !activeUser) return;
    await services.scheduledService.updateRule({
      actorUserId: activeUser.id,
      ...payload,
    });
    await refreshAccountsAndLedger();
  }

  async function handleToggleScheduledRuleActive(
    ruleId: string,
    isActive: boolean,
  ) {
    if (!services || !activeUser) return;
    await services.scheduledService.setRuleActive(ruleId, activeUser.id, isActive);
    await refreshAccountsAndLedger();
  }

  async function handleDeleteScheduledRule(ruleId: string) {
    if (!services || !activeUser) return;
    await services.scheduledService.deleteRule(ruleId, activeUser.id);
    await refreshAccountsAndLedger();
  }

  async function handleConfirmPendingOccurrence(
    payload: ConfirmPendingFormPayload,
  ) {
    if (!services || !activeUser) return;
    try {
      await services.scheduledService.confirmOccurrence({
        actorUserId: activeUser.id,
        ...payload,
      });
    } catch (err) {
      if (err instanceof MasterKeyLockedError) {
        setMasterKeyUnlocked(false);
      }
      await refreshAccountsAndLedger();
      throw err;
    }
    await refreshAccountsAndLedger();
  }

  async function handleSkipPendingOccurrence(
    scheduledRuleId: string,
    occurrenceKey: string,
  ) {
    if (!services || !activeUser) return;
    await services.scheduledService.skipOccurrence({
      scheduledRuleId,
      occurrenceKey,
      actorUserId: activeUser.id,
    });
    await refreshAccountsAndLedger();
  }

  function handleBudgetReferenceDateChange(nextDate: string) {
    setBudgetReferenceDate(nextDate);
    void refreshAccountsAndLedger(undefined, undefined, nextDate);
  }

  async function handleCreateBudget(payload: CreateBudgetFormPayload) {
    if (!services || !household || !activeUser) return;
    await services.budgetService.createBudget({
      householdId: household.id,
      actorUserId: activeUser.id,
      ...payload,
    });
    await refreshAccountsAndLedger();
  }

  async function handleUpdateBudget(payload: UpdateBudgetFormPayload) {
    if (!services || !activeUser) return;
    await services.budgetService.updateBudget({
      actorUserId: activeUser.id,
      ...payload,
    });
    await refreshAccountsAndLedger();
  }

  async function handleDeleteBudget(budgetId: string) {
    if (!services || !activeUser) return;
    await services.budgetService.deleteBudget(budgetId, activeUser.id);
    await refreshAccountsAndLedger();
  }

  async function handleUpdateTransaction(payload: UpdateTransactionFormPayload) {
    if (!services || !activeUser) return;
    await services.transactionService.updateTransaction({
      actorUserId: activeUser.id,
      ...payload,
    });
    await refreshAccountsAndLedger();
  }

  async function handleDeleteTransaction(transactionId: string) {
    if (!services || !activeUser) return;
    await services.transactionService.deleteTransaction(transactionId, activeUser.id);
    await refreshAccountsAndLedger();
  }

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={`${import.meta.env.BASE_URL}icons/icon-192.png`}
              alt="Logo de HuchApp"
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-xl object-cover shadow-xs ring-1 ring-black/5"
            />
            <div className="min-w-0">
              <h1 className="truncate text-lg font-semibold tracking-tight text-teal-800 sm:text-xl">
                HuchApp
              </h1>
              <p className="truncate text-xs text-slate-500">
                {household ? household.name : 'Economía doméstica compartida'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeUser && (
              <>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                  Sesión: {activeUser.name}
                </span>
                <button
                  type="button"
                  onClick={lockSession}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Cambiar usuario
                </button>
              </>
            )}
            <ConnectivityBadge />
          </div>
        </div>

        {household && activeUser && (
          <nav
            aria-label="Secciones principales"
            className="mx-auto max-w-4xl overflow-x-auto border-t border-slate-100 px-4 sm:px-6"
          >
            <div role="tablist" className="flex gap-1 py-1.5">
              {(
                [
                  { id: 'transactions', label: 'Movimientos' },
                  { id: 'pending', label: 'Pendientes' },
                  { id: 'budgets', label: 'Presupuestos' },
                  { id: 'accounts', label: 'Cuentas' },
                  { id: 'categories', label: 'Categorías' },
                  { id: 'household', label: 'Hogar' },
                ] as const
              ).map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={
                      selected
                        ? 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-teal-700 px-3.5 py-1.5 text-sm font-semibold text-white'
                        : 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }
                  >
                    <span>{tab.label}</span>
                    {tab.id === 'pending' && pendingOccurrences.length > 0 && (
                      <span
                        className={
                          selected
                            ? 'rounded-full bg-white/20 px-1.5 py-0.5 text-[11px] font-bold text-white'
                            : 'rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800'
                        }
                      >
                        {pendingOccurrences.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 pt-6 pb-24 sm:px-6 sm:py-8">
        {services && !services.isPersistent && (
          <div
            role="note"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
          >
            Modo sin persistencia en disco: OPFS no está disponible en este
            navegador (los cambios solo duran esta sesión).
          </div>
        )}

        {loading && (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm text-slate-600">
              Cargando base de datos local...
            </p>
          </section>
        )}

        {!loading && initError && (
          <section
            role="alert"
            className={
              initErrorIsOpfsLock
                ? 'rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950'
                : 'rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800'
            }
          >
            <p className="font-semibold">
              {initErrorIsOpfsLock
                ? 'HuchApp ya está abierta en otra pestaña o ventana'
                : 'Error al abrir la base de datos local'}
            </p>
            <p className="mt-1">{initError}</p>
            {initErrorIsOpfsLock && (
              <p className="mt-2 text-xs text-amber-900">
                Tus datos locales siguen intactos y no se han borrado. Cierra las
                demás pestañas o ventanas donde tengas abierta HuchApp y pulsa
                Reintentar.
              </p>
            )}
            <button
              type="button"
              onClick={handleRetryInit}
              className="mt-4 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800"
            >
              Reintentar
            </button>
          </section>
        )}

        {oauthNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900"
          >
            <span>{oauthNotice}</span>
            <button
              type="button"
              onClick={() => setOauthNotice(null)}
              className="font-semibold text-teal-800 hover:underline"
            >
              Cerrar
            </button>
          </div>
        )}

        {!loading && !initError && !household && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setOnboardingMode('create')}
                className={
                  onboardingMode === 'create'
                    ? 'rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white'
                    : 'rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50'
                }
              >
                Nuevo hogar
              </button>
              <button
                type="button"
                onClick={() => setOnboardingMode('restore')}
                className={
                  onboardingMode === 'restore'
                    ? 'rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white'
                    : 'rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50'
                }
              >
                Importar copia de seguridad
              </button>
              <button
                type="button"
                onClick={() => setOnboardingMode('join')}
                className={
                  onboardingMode === 'join'
                    ? 'rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white'
                    : 'rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50'
                }
              >
                Unirme desde Google Drive
              </button>
            </div>

            {onboardingMode === 'create' ? (
              <HouseholdSetupForm onSubmit={handleSetupHousehold} />
            ) : onboardingMode === 'restore' ? (
              <ImportBackupCard onImportBackup={handleRestoreBackup} />
            ) : (
              <JoinHouseholdDriveCard
                state={driveState}
                onStartConnect={handleStartDriveConnect}
                onJoinHousehold={handleJoinHouseholdFromDrive}
              />
            )}
          </div>
        )}

        {!loading && !initError && household && !activeUser && (
          <PinLoginView
            householdName={household.name}
            members={members}
            onAuthenticate={handleAuthenticate}
          />
        )}

        {!loading && !initError && household && activeUser && conflicts.length > 0 && (
          <div
            role="region"
            aria-label="Aviso de conflictos de sincronización"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 shadow-xs"
          >
            <p className="font-medium">
              Tienes {conflicts.length}{' '}
              {conflicts.length === 1
                ? 'conflicto de sincronización pendiente'
                : 'conflictos de sincronización pendientes'}{' '}
              de revisar.
            </p>
            <button
              type="button"
              onClick={() => setConflictsModalOpen(true)}
              className="rounded-xl bg-amber-800 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-900"
            >
              Revisar conflictos
            </button>
          </div>
        )}

        {!loading && !initError && household && activeUser && activeTab === 'transactions' && (
          <TransactionsPanel
            currency={household.currency}
            accounts={accounts}
            balances={balances}
            categories={categories}
            transactions={transactions}
            filters={txFilters}
            masterKeyUnlocked={masterKeyUnlocked}
            onUnlockMasterKey={handleUnlockMasterKey}
            onFiltersChange={handleFiltersChange}
            onCreateTransaction={handleCreateTransaction}
            onUpdateTransaction={handleUpdateTransaction}
            onDeleteTransaction={handleDeleteTransaction}
            onAttachReceipt={handleAttachReceipt}
            onLoadReceipt={handleLoadReceipt}
            onDeleteReceipt={handleDeleteReceipt}
          />
        )}

        {!loading && !initError && household && activeUser && activeTab === 'pending' && (
          <ScheduledPanel
            currency={household.currency}
            accounts={accounts}
            categories={categories}
            rules={scheduledRules}
            pending={pendingOccurrences}
            horizonDays={pendingHorizonDays}
            onHorizonDaysChange={handleHorizonDaysChange}
            onCreateRule={handleCreateScheduledRule}
            onUpdateRule={handleUpdateScheduledRule}
            onToggleRuleActive={handleToggleScheduledRuleActive}
            onDeleteRule={handleDeleteScheduledRule}
            onConfirmOccurrence={handleConfirmPendingOccurrence}
            onSkipOccurrence={handleSkipPendingOccurrence}
          />
        )}

        {!loading && !initError && household && activeUser && activeTab === 'budgets' && (
          <BudgetsPanel
            currency={household.currency}
            accounts={accounts}
            categories={categories}
            budgets={budgets}
            referenceDate={budgetReferenceDate}
            onReferenceDateChange={handleBudgetReferenceDateChange}
            onCreateBudget={handleCreateBudget}
            onUpdateBudget={handleUpdateBudget}
            onDeleteBudget={handleDeleteBudget}
          />
        )}

        {!loading && !initError && household && activeUser && activeTab === 'accounts' && (
          <AccountsPanel
            currency={household.currency}
            accounts={accounts}
            balances={balances}
            onCreateAccount={handleCreateAccount}
            onUpdateAccount={handleUpdateAccount}
            onArchiveAccount={handleArchiveAccount}
            onRestoreAccount={handleRestoreAccount}
          />
        )}

        {!loading && !initError && household && activeUser && activeTab === 'categories' && (
          <CategoriesPanel
            categories={categories}
            onCreateCategory={handleCreateCategory}
            onRenameCategory={handleRenameCategory}
            onArchiveCategory={handleArchiveCategory}
            onRestoreCategory={handleRestoreCategory}
          />
        )}

        {!loading && !initError && household && activeUser && activeTab === 'household' && (
          <>
            <HouseholdSettingsCard
              household={household}
              onRenameHousehold={handleRenameHousehold}
            />
            <LocalBackupCard
              householdName={household.name}
              masterKeyUnlocked={masterKeyUnlocked}
              onDownloadBackup={handleDownloadBackup}
              onUnlockMasterKey={handleUnlockMasterKey}
              onRestoreBackup={handleRestoreBackup}
            />
            <DriveSyncCard
              householdName={household.name}
              state={driveState}
              openConflictsCount={conflicts.length}
              isPersistent={services?.isPersistent ?? true}
              masterKeyUnlocked={masterKeyUnlocked}
              onStartConnect={handleStartDriveConnect}
              onDownloadBackup={handleDownloadBackup}
              onUnlockMasterKey={handleUnlockMasterKey}
              onCreateFolder={handleCreateDriveFolder}
              onLinkFolder={handleLinkDriveFolder}
              onSyncNow={handleSyncNow}
              onToggleAutoSync={handleToggleDriveAutoSync}
              onDisconnect={handleDisconnectDrive}
              onOpenConflicts={() => setConflictsModalOpen(true)}
            />
            <MembersPanel
              currentUser={activeUser}
              members={members}
              onAddMember={handleAddMember}
              onRenameMember={handleRenameMember}
              onChangeOwnPin={handleChangeOwnPin}
              onResetMemberPin={handleResetMemberPin}
              onDeactivateMember={handleDeactivateMember}
            />
          </>
        )}

        {household && activeUser && (
          <SyncConflictsModal
            isOpen={conflictsModalOpen}
            currency={household.currency}
            conflicts={conflicts}
            onResolveConflict={handleResolveConflict}
            onClose={() => setConflictsModalOpen(false)}
          />
        )}
      </main>
    </div>
  );
}
