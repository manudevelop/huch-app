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
import type { Category } from '../features/categories/categoryRepository';
import {
  CategoriesPanel,
  type CreateCategoryFormPayload,
} from '../features/categories/CategoriesPanel';
import { HouseholdSettingsCard } from '../features/household/HouseholdSettingsCard';
import { HouseholdSetupForm } from '../features/household/HouseholdSetupForm';
import type { Household } from '../features/household/householdRepository';
import type { SetupHouseholdInput } from '../features/household/householdService';
import { ConnectivityBadge } from '../shared/connectivity/ConnectivityBadge';
import { createBrowserAppServices, type AppServices } from './appServices';

export interface AppProps {
  servicesFactory?: () => Promise<AppServices>;
}

type AppTab = 'accounts' | 'categories' | 'household';

export function App({ servicesFactory = createBrowserAppServices }: AppProps) {
  const [services, setServices] = useState<AppServices | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [activeUser, setActiveUser] = useState<Member | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('accounts');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const loadBaseState = useCallback(async (svc: AppServices) => {
    const [loadedHousehold, loadedMembers] = await Promise.all([
      svc.householdService.getHousehold(),
      svc.memberService.listActiveMembers(),
    ]);
    setHousehold(loadedHousehold);
    setMembers(loadedMembers);
  }, []);

  const loadUserScopedData = useCallback(
    async (svc: AppServices, householdId: string, viewerUserId: string) => {
      await svc.categoryService.ensureDefaultCategories(householdId);
      const [loadedAccounts, loadedCategories] = await Promise.all([
        svc.accountService.listVisibleAccounts(householdId, viewerUserId, {
          includeArchived: true,
        }),
        svc.categoryService.listCategories(householdId, { includeArchived: true }),
      ]);
      setAccounts(loadedAccounts);
      setCategories(loadedCategories);
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      setLoading(true);
      setInitError(null);
      try {
        const svc = await servicesFactory();
        if (cancelled) {
          return;
        }
        setServices(svc);
        await loadBaseState(svc);
      } catch (err) {
        if (!cancelled) {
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
  }, [servicesFactory, loadBaseState]);

  function lockSession() {
    setActiveUser(null);
    setAccounts([]);
    setActiveTab('accounts');
  }

  async function handleSetupHousehold(input: SetupHouseholdInput) {
    if (!services) return;
    const result = await services.householdService.setupHousehold(input);
    setHousehold(result.household);
    setMembers([result.firstMember]);
    await loadUserScopedData(services, result.household.id, result.firstMember.id);
    setActiveUser(result.firstMember);
    setActiveTab('accounts');
  }

  async function handleAuthenticate(memberId: string, pin: string): Promise<boolean> {
    if (!services || !household) return false;
    const member = await services.memberService.authenticateWithPin(memberId, pin);
    if (!member) {
      return false;
    }
    await loadUserScopedData(services, household.id, member.id);
    setActiveUser(member);
    setActiveTab('accounts');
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

  async function refreshAccounts() {
    if (!services || !household || !activeUser) return;
    const list = await services.accountService.listVisibleAccounts(
      household.id,
      activeUser.id,
      { includeArchived: true },
    );
    setAccounts(list);
  }

  async function handleCreateAccount(payload: CreateAccountFormPayload) {
    if (!services || !household || !activeUser) return;
    await services.accountService.createAccount({
      householdId: household.id,
      creatorUserId: activeUser.id,
      ...payload,
    });
    await refreshAccounts();
  }

  async function handleUpdateAccount(payload: UpdateAccountFormPayload) {
    if (!services || !activeUser) return;
    await services.accountService.updateAccount({
      viewerUserId: activeUser.id,
      ...payload,
    });
    await refreshAccounts();
  }

  async function handleArchiveAccount(accountId: string) {
    if (!services || !activeUser) return;
    await services.accountService.archiveAccount(accountId, activeUser.id);
    await refreshAccounts();
  }

  async function handleRestoreAccount(accountId: string) {
    if (!services || !activeUser) return;
    await services.accountService.restoreAccount(accountId, activeUser.id);
    await refreshAccounts();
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

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold tracking-tight text-teal-800 sm:text-xl">
              HuchApp
            </h1>
            <p className="truncate text-xs text-slate-500">
              {household ? household.name : 'Economía doméstica compartida'}
            </p>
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
            className="mx-auto max-w-4xl border-t border-slate-100 px-4 sm:px-6"
          >
            <div role="tablist" className="flex gap-1 py-1.5">
              {(
                [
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
                        ? 'rounded-lg bg-teal-700 px-3.5 py-1.5 text-sm font-semibold text-white'
                        : 'rounded-lg px-3.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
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
            className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800"
          >
            <p className="font-semibold">Error al abrir la base de datos local</p>
            <p className="mt-1">{initError}</p>
          </section>
        )}

        {!loading && !initError && !household && (
          <HouseholdSetupForm onSubmit={handleSetupHousehold} />
        )}

        {!loading && !initError && household && !activeUser && (
          <PinLoginView
            householdName={household.name}
            members={members}
            onAuthenticate={handleAuthenticate}
          />
        )}

        {!loading && !initError && household && activeUser && activeTab === 'accounts' && (
          <AccountsPanel
            currency={household.currency}
            accounts={accounts}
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
      </main>
    </div>
  );
}
