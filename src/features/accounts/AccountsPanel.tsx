import { useMemo, useState, type FormEvent } from 'react';
import {
  formatCents,
  formatCentsForInput,
  parseAmountToCents,
} from '../../shared/money/money';
import { MobileFab } from '../../shared/ui/MobileFab';
import { Modal } from '../../shared/ui/Modal';
import type {
  Account,
  AccountType,
  AccountVisibility,
} from './accountRepository';

export interface CreateAccountFormPayload {
  name: string;
  type: AccountType;
  visibility: AccountVisibility;
  initialBalanceCents: number;
}

export interface UpdateAccountFormPayload {
  accountId: string;
  name: string;
  type: AccountType;
  initialBalanceCents: number;
}

export interface AccountsPanelProps {
  currency: string;
  accounts: readonly Account[];
  balances?: Record<string, number>;
  onCreateAccount: (payload: CreateAccountFormPayload) => Promise<void>;
  onUpdateAccount: (payload: UpdateAccountFormPayload) => Promise<void>;
  onArchiveAccount: (accountId: string) => Promise<void>;
  onRestoreAccount: (accountId: string) => Promise<void>;
}

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: 'Corriente',
  savings: 'Ahorro',
  cash: 'Efectivo',
  card: 'Tarjeta',
};

export function AccountsPanel({
  currency,
  accounts,
  balances,
  onCreateAccount,
  onUpdateAccount,
  onArchiveAccount,
  onRestoreAccount,
}: AccountsPanelProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('checking');
  const [visibility, setVisibility] = useState<AccountVisibility>('shared');
  const [balanceInput, setBalanceInput] = useState('0.00');
  const [showArchived, setShowArchived] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState<AccountType>('checking');
  const [editBalanceInput, setEditBalanceInput] = useState('0.00');

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function openCreateModal() {
    setCreateError(null);
    setFeedback(null);
    setIsCreateOpen(true);
  }

  function closeCreateModal() {
    setCreateError(null);
    setIsCreateOpen(false);
  }

  const visibleAccounts = useMemo(
    () => (showArchived ? accounts : accounts.filter((a) => !a.isArchived)),
    [accounts, showArchived],
  );

  const sharedAccounts = useMemo(
    () => visibleAccounts.filter((a) => a.visibility === 'shared'),
    [visibleAccounts],
  );
  const personalAccounts = useMemo(
    () => visibleAccounts.filter((a) => a.visibility === 'personal'),
    [visibleAccounts],
  );

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setFeedback(null);

    if (!name.trim()) {
      setCreateError('El nombre de la cuenta es obligatorio.');
      return;
    }

    let initialBalanceCents: number;
    try {
      initialBalanceCents = parseAmountToCents(balanceInput);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Saldo inicial inválido.',
      );
      return;
    }

    setBusy(true);
    try {
      await onCreateAccount({
        name: name.trim(),
        type,
        visibility,
        initialBalanceCents,
      });
      setName('');
      setBalanceInput('0.00');
      setCreateError(null);
      setIsCreateOpen(false);
      setFeedback('Cuenta creada correctamente.');
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'No se pudo crear la cuenta.',
      );
    } finally {
      setBusy(false);
    }
  }

  function startEdit(account: Account) {
    setEditingId(account.id);
    setEditName(account.name);
    setEditType(account.type);
    setEditBalanceInput(formatCentsForInput(account.initialBalanceCents));
    setError(null);
    setFeedback(null);
  }

  async function handleUpdate(event: FormEvent<HTMLFormElement>, accountId: string) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    if (!editName.trim()) {
      setError('El nombre de la cuenta es obligatorio.');
      return;
    }

    let initialBalanceCents: number;
    try {
      initialBalanceCents = parseAmountToCents(editBalanceInput);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saldo inicial inválido.');
      return;
    }

    setBusy(true);
    try {
      await onUpdateAccount({
        accountId,
        name: editName.trim(),
        type: editType,
        initialBalanceCents,
      });
      setEditingId(null);
      setFeedback('Cuenta actualizada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la cuenta.');
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive(accountId: string) {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onArchiveAccount(accountId);
      if (editingId === accountId) {
        setEditingId(null);
      }
      setFeedback('Cuenta archivada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo archivar la cuenta.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore(accountId: string) {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onRestoreAccount(accountId);
      setFeedback('Cuenta restaurada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo restaurar la cuenta.');
    } finally {
      setBusy(false);
    }
  }

  function renderAccountList(title: string, subtitle: string, list: readonly Account[]) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
          </div>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {list.length} {list.length === 1 ? 'cuenta' : 'cuentas'}
          </span>
        </div>

        {list.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
            No hay cuentas en esta sección todavía.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {list.map((account) => {
              const isEditing = editingId === account.id;
              return (
                <li key={account.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={
                            account.isArchived
                              ? 'font-medium text-slate-400 line-through dark:text-slate-500'
                              : 'font-medium text-slate-900 dark:text-slate-100'
                          }
                        >
                          {account.name}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {ACCOUNT_TYPE_LABELS[account.type]}
                        </span>
                        {account.isArchived && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950/70 dark:text-amber-200">
                            Archivada
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm font-semibold tabular-nums text-teal-800 dark:text-teal-300">
                        {formatCents(
                          balances?.[account.id] ?? account.initialBalanceCents,
                          currency,
                        )}
                      </p>
                      {balances &&
                        balances[account.id] !== undefined &&
                        balances[account.id] !== account.initialBalanceCents && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Saldo inicial:{' '}
                            {formatCents(account.initialBalanceCents, currency)}
                          </p>
                        )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {!account.isArchived && (
                        <>
                          <button
                            type="button"
                            aria-label={`Editar ${account.name}`}
                            onClick={() => startEdit(account)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            aria-label={`Archivar ${account.name}`}
                            disabled={busy}
                            onClick={() => handleArchive(account.id)}
                            className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/50"
                          >
                            Archivar
                          </button>
                        </>
                      )}
                      {account.isArchived && (
                        <button
                          type="button"
                          aria-label={`Restaurar ${account.name}`}
                          disabled={busy}
                          onClick={() => handleRestore(account.id)}
                          className="rounded-lg border border-teal-200 px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50 disabled:opacity-50 dark:border-teal-800 dark:text-teal-300 dark:hover:bg-teal-950/50"
                        >
                          Restaurar
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <form
                      onSubmit={(e) => handleUpdate(e, account.id)}
                      className="mt-3 grid gap-3 rounded-xl border border-teal-200 bg-teal-50/40 p-3 dark:border-teal-900 dark:bg-teal-950/30 sm:grid-cols-3"
                      noValidate
                    >
                      <div>
                        <label
                          htmlFor={`edit-name-${account.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Editar nombre de {account.name}
                        </label>
                        <input
                          id={`edit-name-${account.id}`}
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-type-${account.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Tipo
                        </label>
                        <select
                          id={`edit-type-${account.id}`}
                          value={editType}
                          onChange={(e) => setEditType(e.target.value as AccountType)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          {Object.entries(ACCOUNT_TYPE_LABELS).map(([key, label]) => (
                            <option key={key} value={key}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-balance-${account.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Saldo inicial ({currency})
                        </label>
                        <input
                          id={`edit-balance-${account.id}`}
                          type="text"
                          inputMode="decimal"
                          value={editBalanceInput}
                          onChange={(e) => setEditBalanceInput(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                      <div className="flex gap-2 sm:col-span-3">
                        <button
                          type="submit"
                          disabled={busy}
                          className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                          Guardar cambios
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-white dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Cuentas del hogar y personales
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Gestiona tus cuentas compartidas y privadas desde un único panel.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600 dark:border-slate-600"
              />
              Mostrar archivadas
            </label>
            <button
              type="button"
              onClick={openCreateModal}
              className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 sm:text-sm"
            >
              + Nueva cuenta
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
          >
            {error}
          </div>
        )}
        {feedback && (
          <p className="mt-3 text-sm font-medium text-emerald-700 dark:text-emerald-400">{feedback}</p>
        )}
      </div>

      {renderAccountList(
        'Cuentas compartidas',
        'Visibles y gestionables por todos los miembros del hogar.',
        sharedAccounts,
      )}

      {renderAccountList(
        'Mis cuentas personales',
        'Solo visibles en tu sesión; ocultas al resto de convivientes.',
        personalAccounts,
      )}

      <Modal
        isOpen={isCreateOpen}
        title="Nueva cuenta"
        onClose={closeCreateModal}
        disableClose={busy}
      >
        {createError && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
          >
            {createError}
          </div>
        )}

        <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2" noValidate>
          <div>
            <label
              htmlFor="account-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Nombre de la cuenta
            </label>
            <input
              id="account-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Cuenta Casa"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor="account-type"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Tipo de cuenta
            </label>
            <select
              id="account-type"
              value={type}
              onChange={(e) => setType(e.target.value as AccountType)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {Object.entries(ACCOUNT_TYPE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="account-visibility"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Visibilidad
            </label>
            <select
              id="account-visibility"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as AccountVisibility)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="shared">Compartida (hogar)</option>
              <option value="personal">Personal (solo tú)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="account-balance"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Saldo inicial ({currency})
            </label>
            <input
              id="account-balance"
              type="text"
              inputMode="decimal"
              value={balanceInput}
              onChange={(e) => setBalanceInput(e.target.value)}
              placeholder="0.00"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800 sm:col-span-2">
            <button
              type="button"
              disabled={busy}
              onClick={closeCreateModal}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              Crear cuenta
            </button>
          </div>
        </form>
      </Modal>

      {!isCreateOpen && (
        <MobileFab
          label="Acceso rápido: Nueva cuenta"
          onClick={openCreateModal}
        />
      )}
    </section>
  );
}
