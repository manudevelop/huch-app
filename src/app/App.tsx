import { useCallback, useEffect, useState } from 'react';
import { MembersPanel } from '../features/auth/MembersPanel';
import type { Member } from '../features/auth/memberRepository';
import { PinLoginView } from '../features/auth/PinLoginView';
import { HouseholdSettingsCard } from '../features/household/HouseholdSettingsCard';
import { HouseholdSetupForm } from '../features/household/HouseholdSetupForm';
import type { Household } from '../features/household/householdRepository';
import type { SetupHouseholdInput } from '../features/household/householdService';
import { ConnectivityBadge } from '../shared/connectivity/ConnectivityBadge';
import { createBrowserAppServices, type AppServices } from './appServices';

export interface AppProps {
  servicesFactory?: () => Promise<AppServices>;
}

export function App({ servicesFactory = createBrowserAppServices }: AppProps) {
  const [services, setServices] = useState<AppServices | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [activeUser, setActiveUser] = useState<Member | null>(null);
  const [loading, setLoading] = useState(true);

  const loadState = useCallback(async (svc: AppServices) => {
    const [loadedHousehold, loadedMembers] = await Promise.all([
      svc.householdService.getHousehold(),
      svc.memberService.listActiveMembers(),
    ]);
    setHousehold(loadedHousehold);
    setMembers(loadedMembers);
  }, []);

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
        await loadState(svc);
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
  }, [servicesFactory, loadState]);

  async function handleSetupHousehold(input: SetupHouseholdInput) {
    if (!services) return;
    const result = await services.householdService.setupHousehold(input);
    setHousehold(result.household);
    setMembers([result.firstMember]);
    setActiveUser(result.firstMember);
  }

  async function handleAuthenticate(memberId: string, pin: string): Promise<boolean> {
    if (!services) return false;
    const member = await services.memberService.authenticateWithPin(memberId, pin);
    if (!member) {
      return false;
    }
    setActiveUser(member);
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
      setActiveUser(null);
    }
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
                  onClick={() => setActiveUser(null)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Cambiar usuario
                </button>
              </>
            )}
            <ConnectivityBadge />
          </div>
        </div>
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

        {!loading && !initError && household && activeUser && (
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
