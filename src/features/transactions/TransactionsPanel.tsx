import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  formatCents,
  formatCentsForInput,
  parseAmountToCents,
} from '../../shared/money/money';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { MobileFab } from '../../shared/ui/MobileFab';
import { Modal } from '../../shared/ui/Modal';
import type { Account } from '../accounts/accountRepository';
import type { Category } from '../categories/categoryRepository';
import { buildCategoryTree } from '../categories/categoryService';
import { ReceiptViewerModal } from '../receipts/ReceiptViewerModal';
import type { DecryptedReceipt } from '../receipts/receiptService';
import type { TransactionType, VisibleTransaction } from './transactionRepository';
import type { TransactionFilters } from './transactionService';

export interface CreateTransactionFormPayload {
  type: TransactionType;
  accountId: string;
  counterpartAccountId: string | null;
  amountCents: number;
  categoryId: string | null;
  transactionDate: string;
  description: string;
  receiptFile?: File | null;
}

export interface UpdateTransactionFormPayload {
  transactionId: string;
  accountId: string;
  counterpartAccountId: string | null;
  amountCents: number;
  categoryId: string | null;
  transactionDate: string;
  description: string;
}

export interface TransactionsPanelProps {
  currency: string;
  accounts: readonly Account[];
  balances: Record<string, number>;
  categories: readonly Category[];
  transactions: readonly VisibleTransaction[];
  filters: TransactionFilters;
  masterKeyUnlocked?: boolean;
  onUnlockMasterKey?: (passphrase: string) => Promise<boolean>;
  onFiltersChange: (next: TransactionFilters) => void;
  onCreateTransaction: (payload: CreateTransactionFormPayload) => Promise<void>;
  onUpdateTransaction: (payload: UpdateTransactionFormPayload) => Promise<void>;
  onDeleteTransaction: (transactionId: string) => Promise<void>;
  onAttachReceipt?: (transactionId: string, file: File) => Promise<void>;
  onLoadReceipt?: (receiptId: string) => Promise<DecryptedReceipt>;
  onDeleteReceipt?: (receiptId: string) => Promise<void>;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatRecordedAt(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(parsed);
}

export function TransactionsPanel({
  currency,
  accounts,
  balances,
  categories,
  transactions,
  filters,
  masterKeyUnlocked = true,
  onUnlockMasterKey,
  onFiltersChange,
  onCreateTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onAttachReceipt,
  onLoadReceipt,
  onDeleteReceipt,
}: TransactionsPanelProps) {
  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.isArchived),
    [accounts],
  );
  const activeCategories = useMemo(
    () => categories.filter((c) => !c.isArchived),
    [categories],
  );

  const [type, setType] = useState<TransactionType>('expense');
  const [accountId, setAccountId] = useState<string>(activeAccounts[0]?.id ?? '');
  const [counterpartAccountId, setCounterpartAccountId] = useState<string>(
    activeAccounts[1]?.id ?? '',
  );
  const [amountInput, setAmountInput] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [transactionDate, setTransactionDate] = useState(getTodayIsoDate);
  const [description, setDescription] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  const [unlockPassphrase, setUnlockPassphrase] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [viewerTxId, setViewerTxId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAccountId, setEditAccountId] = useState('');
  const [editCounterpartId, setEditCounterpartId] = useState('');
  const [editAmountInput, setEditAmountInput] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editDescription, setEditDescription] = useState('');

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [pendingDeleteTx, setPendingDeleteTx] =
    useState<VisibleTransaction | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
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

  const effectiveAccountId =
    activeAccounts.some((a) => a.id === accountId)
      ? accountId
      : (activeAccounts[0]?.id ?? '');

  const effectiveCounterpartId =
    activeAccounts.some(
      (a) => a.id === counterpartAccountId && a.id !== effectiveAccountId,
    )
      ? counterpartAccountId
      : (activeAccounts.find((a) => a.id !== effectiveAccountId)?.id ?? '');

  const categoryTreeByKind = useMemo(() => {
    const tree = buildCategoryTree(activeCategories);
    return {
      expense: tree.filter((n) => n.kind === 'expense'),
      income: tree.filter((n) => n.kind === 'income'),
      all: tree,
    };
  }, [activeCategories]);

  function renderCategoryOptions(kind: 'expense' | 'income' | 'all') {
    const nodes = categoryTreeByKind[kind];
    return nodes.map((parent) => (
      <optgroup key={parent.id} label={parent.name}>
        <option value={parent.id}>{parent.name} (general)</option>
        {parent.children.map((child) => (
          <option key={child.id} value={child.id}>
            {parent.name} · {child.name}
          </option>
        ))}
      </optgroup>
    ));
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setFeedback(null);

    if (!effectiveAccountId) {
      setCreateError('Crea primero al menos una cuenta activa para registrar movimientos.');
      return;
    }

    let amountCents: number;
    try {
      amountCents = parseAmountToCents(amountInput);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Importe inválido.');
      return;
    }

    if (amountCents <= 0) {
      setCreateError('El importe del movimiento debe ser mayor que cero.');
      return;
    }

    if (type === 'transfer') {
      if (!effectiveCounterpartId || effectiveCounterpartId === effectiveAccountId) {
        setCreateError('Necesitas al menos dos cuentas distintas para hacer una transferencia.');
        return;
      }
    }

    setBusy(true);
    try {
      await onCreateTransaction({
        type,
        accountId: effectiveAccountId,
        counterpartAccountId: type === 'transfer' ? effectiveCounterpartId : null,
        amountCents,
        categoryId: type === 'transfer' ? null : categoryId || null,
        transactionDate,
        description: description.trim(),
        receiptFile,
      });
      setAmountInput('');
      setDescription('');
      setReceiptFile(null);
      setCreateError(null);
      setIsCreateOpen(false);
      setFeedback('Movimiento registrado.');
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'No se pudo registrar el movimiento.',
      );
    } finally {
      setBusy(false);
    }
  }

  function startEdit(tx: VisibleTransaction) {
    setEditingId(tx.id);
    setEditAccountId(tx.accountId ?? '');
    setEditCounterpartId(tx.counterpartAccountId ?? '');
    setEditAmountInput(formatCentsForInput(tx.amountCents));
    setEditCategoryId(tx.categoryId ?? '');
    setEditDate(tx.transactionDate);
    setEditDescription(tx.description);
    setError(null);
    setFeedback(null);
  }

  async function handleUpdate(event: FormEvent<HTMLFormElement>, tx: VisibleTransaction) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    let amountCents: number;
    try {
      amountCents = parseAmountToCents(editAmountInput);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Importe inválido.');
      return;
    }

    if (amountCents <= 0) {
      setError('El importe del movimiento debe ser mayor que cero.');
      return;
    }

    setBusy(true);
    try {
      await onUpdateTransaction({
        transactionId: tx.id,
        accountId: editAccountId,
        counterpartAccountId: tx.type === 'transfer' ? editCounterpartId : null,
        amountCents,
        categoryId: tx.type === 'transfer' ? null : editCategoryId || null,
        transactionDate: editDate,
        description: editDescription.trim(),
      });
      setEditingId(null);
      setFeedback('Movimiento actualizado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el movimiento.');
    } finally {
      setBusy(false);
    }
  }

  function requestDelete(tx: VisibleTransaction) {
    setDeleteError(null);
    setError(null);
    setFeedback(null);
    setPendingDeleteTx(tx);
  }

  function cancelDelete() {
    setDeleteError(null);
    setPendingDeleteTx(null);
  }

  async function confirmDelete() {
    if (!pendingDeleteTx) {
      return;
    }
    const targetId = pendingDeleteTx.id;
    setDeleteError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onDeleteTransaction(targetId);
      if (editingId === targetId) {
        setEditingId(null);
      }
      setPendingDeleteTx(null);
      setFeedback('Movimiento eliminado.');
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'No se pudo eliminar el movimiento.',
      );
    } finally {
      setBusy(false);
    }
  }

  function handleSelectNewReceipt(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    setReceiptFile(file);
  }

  async function handleAttachExistingReceipt(
    transactionId: string,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !onAttachReceipt) {
      return;
    }
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onAttachReceipt(transactionId, file);
      setFeedback('Ticket adjuntado y cifrado localmente.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo adjuntar el ticket.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlockSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onUnlockMasterKey) {
      return;
    }
    setUnlockError(null);
    setBusy(true);
    try {
      const ok = await onUnlockMasterKey(unlockPassphrase);
      if (!ok) {
        setUnlockError('La clave maestra introducida no coincide con la del hogar.');
      } else {
        setUnlockPassphrase('');
        setFeedback('Clave maestra desbloqueada en este dispositivo.');
      }
    } catch (err) {
      setUnlockError(
        err instanceof Error ? err.message : 'No se pudo desbloquear la clave maestra.',
      );
    } finally {
      setBusy(false);
    }
  }

  function updateFilter<K extends keyof TransactionFilters>(
    key: K,
    value: TransactionFilters[K] | '',
  ) {
    const next: TransactionFilters = { ...filters };
    if (!value) {
      delete next[key];
    } else {
      next[key] = value;
    }
    onFiltersChange(next);
  }

  const viewingTransaction = viewerTxId
    ? transactions.find((tx) => tx.id === viewerTxId && tx.receiptId !== null) ?? null
    : null;

  return (
    <section className="space-y-5">
      {!masterKeyUnlocked && onUnlockMasterKey && (
        <form
          onSubmit={handleUnlockSubmit}
          className="rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-sm dark:border-amber-800 dark:bg-amber-950/50"
          noValidate
        >
          <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">
            Desbloquea la clave maestra del hogar para cifrar o ver tickets
          </p>
          <p className="mt-0.5 text-xs text-amber-900 dark:text-amber-200">
            Solo necesitas introducirla una vez en este dispositivo; se guardará como
            clave criptográfica no exportable.
          </p>
          {unlockError && (
            <p role="alert" className="mt-2 text-xs font-medium text-rose-700 dark:text-rose-400">
              {unlockError}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="min-w-52 flex-1">
              <label
                htmlFor="unlock-master-key"
                className="block text-xs font-medium text-amber-950 dark:text-amber-200"
              >
                Clave maestra del hogar
              </label>
              <input
                id="unlock-master-key"
                type="password"
                value={unlockPassphrase}
                onChange={(e) => setUnlockPassphrase(e.target.value)}
                className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm text-slate-900 dark:border-amber-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-amber-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-900 disabled:opacity-60 dark:bg-amber-600 dark:hover:bg-amber-500"
            >
              Desbloquear clave
            </button>
          </div>
        </form>
      )}

      {activeAccounts.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {activeAccounts.map((acc) => (
            <div
              key={acc.id}
              className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-medium text-slate-700 dark:text-slate-200">
                  {acc.name}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {acc.visibility === 'shared' ? 'Compartida' : 'Personal'}
                </span>
              </div>
              <p className="mt-1 text-lg font-bold tabular-nums text-teal-800 dark:text-teal-300">
                {formatCents(balances[acc.id] ?? acc.initialBalanceCents, currency)}
              </p>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
        >
          {error}
        </div>
      )}
      {feedback && (
        <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
          {feedback}
        </p>
      )}

      {activeAccounts.length === 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          Crea primero al menos una cuenta en la pestaña <strong>Cuentas</strong>{' '}
          para empezar a registrar gastos e ingresos.
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Historial</h2>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {transactions.length}{' '}
              {transactions.length === 1 ? 'movimiento' : 'movimientos'}
            </span>
          </div>
          <button
            type="button"
            disabled={activeAccounts.length === 0}
            onClick={openCreateModal}
            className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 sm:text-sm"
          >
            + Añadir movimiento
          </button>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label
              htmlFor="filter-account"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              Filtrar por cuenta
            </label>
            <select
              id="filter-account"
              value={filters.accountId ?? ''}
              onChange={(e) => updateFilter('accountId', e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Todas las cuentas</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-type"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              Filtrar por tipo
            </label>
            <select
              id="filter-type"
              value={filters.type ?? ''}
              onChange={(e) =>
                updateFilter('type', e.target.value as TransactionType | '')
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Todos</option>
              <option value="expense">Gastos</option>
              <option value="income">Ingresos</option>
              <option value="transfer">Transferencias</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-category"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              Filtrar por categoría
            </label>
            <select
              id="filter-category"
              value={filters.categoryId ?? ''}
              onChange={(e) => updateFilter('categoryId', e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Todas las categorías</option>
              {renderCategoryOptions('all')}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-from"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              Desde
            </label>
            <input
              id="filter-from"
              type="date"
              value={filters.fromDate ?? ''}
              onChange={(e) => updateFilter('fromDate', e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="filter-to"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              Hasta
            </label>
            <input
              id="filter-to"
              type="date"
              value={filters.toDate ?? ''}
              onChange={(e) => updateFilter('toDate', e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        {transactions.length === 0 ? (
          <p className="mt-5 text-sm text-slate-500 dark:text-slate-400">
            No hay movimientos que coincidan con los filtros actuales.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {transactions.map((tx) => {
              const isEditing = editingId === tx.id;
              const categoryLabel = tx.categoryName
                ? tx.parentCategoryName
                  ? `${tx.parentCategoryName} · ${tx.categoryName}`
                  : tx.categoryName
                : null;
              const titleText =
                tx.description ||
                categoryLabel ||
                (tx.type === 'transfer'
                  ? 'Transferencia'
                  : tx.type === 'income'
                    ? 'Ingreso'
                    : 'Gasto');

              const amountDisplay =
                tx.type === 'expense'
                  ? `-${formatCents(tx.amountCents, currency)}`
                  : tx.type === 'income'
                    ? `+${formatCents(tx.amountCents, currency)}`
                    : formatCents(tx.amountCents, currency);

              const amountClass =
                tx.type === 'expense'
                  ? 'font-semibold tabular-nums text-rose-700 dark:text-rose-400'
                  : tx.type === 'income'
                    ? 'font-semibold tabular-nums text-emerald-700 dark:text-emerald-400'
                    : 'font-semibold tabular-nums text-sky-700 dark:text-sky-400';

              return (
                <li key={tx.id} className="py-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {titleText}
                        </span>
                        {categoryLabel && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {categoryLabel}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                        {tx.type === 'transfer'
                          ? `${tx.accountName} → ${tx.counterpartAccountName}`
                          : tx.accountName}{' '}
                        · {tx.transactionDate}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                        Registrado por {tx.createdByUserName} ·{' '}
                        {formatRecordedAt(tx.recordedAt)}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <span className={`text-sm ${amountClass}`}>
                        {amountDisplay}
                      </span>
                      <div className="flex flex-wrap justify-end gap-2">
                        {tx.receiptId && onLoadReceipt && (
                          <button
                            type="button"
                            aria-label={`Ver ticket de ${titleText}`}
                            onClick={() => setViewerTxId(tx.id)}
                            className="rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200 dark:hover:bg-teal-950"
                          >
                            Ver ticket
                          </button>
                        )}
                        {tx.canMutate && (
                          <>
                            <button
                              type="button"
                              aria-label={`Editar ${titleText}`}
                              onClick={() => startEdit(tx)}
                              className="rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              aria-label={`Eliminar ${titleText}`}
                              disabled={busy}
                              onClick={() => requestDelete(tx)}
                              className="rounded-md border border-rose-200 px-2 py-0.5 text-xs text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/50"
                            >
                              Eliminar
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {isEditing && (
                    <form
                      onSubmit={(e) => handleUpdate(e, tx)}
                      className="mt-3 grid gap-2 rounded-xl border border-teal-200 bg-teal-50/40 p-3 dark:border-teal-900 dark:bg-teal-950/30 sm:grid-cols-3"
                      noValidate
                    >
                      <div>
                        <label
                          htmlFor={`edit-amount-${tx.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Editar importe ({currency})
                        </label>
                        <input
                          id={`edit-amount-${tx.id}`}
                          type="text"
                          inputMode="decimal"
                          value={editAmountInput}
                          onChange={(e) => setEditAmountInput(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-date-${tx.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Fecha
                        </label>
                        <input
                          id={`edit-date-${tx.id}`}
                          type="date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-desc-${tx.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Descripción
                        </label>
                        <input
                          id={`edit-desc-${tx.id}`}
                          type="text"
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-acc-${tx.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          {tx.type === 'transfer' ? 'Cuenta origen' : 'Cuenta'}
                        </label>
                        <select
                          id={`edit-acc-${tx.id}`}
                          value={editAccountId}
                          onChange={(e) => setEditAccountId(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          {accounts.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              {acc.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {tx.type === 'transfer' ? (
                        <div>
                          <label
                            htmlFor={`edit-counterpart-${tx.id}`}
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            Cuenta destino
                          </label>
                          <select
                            id={`edit-counterpart-${tx.id}`}
                            value={editCounterpartId}
                            onChange={(e) => setEditCounterpartId(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          >
                            {accounts
                              .filter((acc) => acc.id !== editAccountId)
                              .map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.name}
                                </option>
                              ))}
                          </select>
                        </div>
                      ) : (
                        <div>
                          <label
                            htmlFor={`edit-cat-${tx.id}`}
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            Categoría
                          </label>
                          <select
                            id={`edit-cat-${tx.id}`}
                            value={editCategoryId}
                            onChange={(e) => setEditCategoryId(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          >
                            <option value="">Sin categoría</option>
                            {renderCategoryOptions(tx.type)}
                          </select>
                        </div>
                      )}

                      {onAttachReceipt && (
                        <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
                          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            {tx.receiptId ? 'Reemplazar ticket:' : 'Adjuntar ticket:'}
                          </span>
                          <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                            Tomar foto
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              aria-label={`Tomar foto ticket para ${titleText}`}
                              disabled={busy}
                              onChange={(e) => handleAttachExistingReceipt(tx.id, e)}
                              className="sr-only"
                            />
                          </label>
                          <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                            Elegir imagen
                            <input
                              type="file"
                              accept="image/*"
                              aria-label={`Elegir imagen ticket para ${titleText}`}
                              disabled={busy}
                              onChange={(e) => handleAttachExistingReceipt(tx.id, e)}
                              className="sr-only"
                            />
                          </label>
                        </div>
                      )}

                      <div className="flex items-end gap-2">
                        <button
                          type="submit"
                          disabled={busy}
                          className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                          Guardar movimiento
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

      <Modal
        isOpen={isCreateOpen}
        title="Nuevo movimiento"
        onClose={closeCreateModal}
        disableClose={busy}
        maxWidthClass="max-w-2xl"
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
              htmlFor="tx-type"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Tipo de movimiento
            </label>
            <select
              id="tx-type"
              value={type}
              onChange={(e) => {
                const nextType = e.target.value as TransactionType;
                setType(nextType);
                setCategoryId('');
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="expense">Gasto</option>
              <option value="income">Ingreso</option>
              <option value="transfer">Transferencia</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="tx-amount"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Importe ({currency})
            </label>
            <input
              id="tx-amount"
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0,00"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor="tx-date"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Fecha
            </label>
            <input
              id="tx-date"
              type="date"
              value={transactionDate}
              onChange={(e) => setTransactionDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="tx-account"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {type === 'transfer' ? 'Cuenta origen' : 'Cuenta'}
            </label>
            <select
              id="tx-account"
              value={effectiveAccountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {activeAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>

          {type === 'transfer' ? (
            <div>
              <label
                htmlFor="tx-counterpart"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Cuenta destino
              </label>
              <select
                id="tx-counterpart"
                value={effectiveCounterpartId}
                onChange={(e) => setCounterpartAccountId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {activeAccounts
                  .filter((acc) => acc.id !== effectiveAccountId)
                  .map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
              </select>
            </div>
          ) : (
            <div>
              <label
                htmlFor="tx-category"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Categoría
              </label>
              <select
                id="tx-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">Sin categoría</option>
                {renderCategoryOptions(type)}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="tx-description"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Descripción
            </label>
            <input
              id="tx-description"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej. Compra semanal"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div className="sm:col-span-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Ticket (opcional):
              </span>
              <label className="cursor-pointer rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                Tomar foto
                <input
                  id="tx-receipt-camera"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  aria-label="Tomar foto del ticket"
                  onChange={handleSelectNewReceipt}
                  className="sr-only"
                />
              </label>
              <label className="cursor-pointer rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                Elegir imagen
                <input
                  id="tx-receipt-file"
                  type="file"
                  accept="image/*"
                  aria-label="Elegir imagen del ticket"
                  onChange={handleSelectNewReceipt}
                  className="sr-only"
                />
              </label>
              {receiptFile && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-xs text-teal-800 dark:bg-teal-950/70 dark:text-teal-200">
                  {receiptFile.name}
                  <button
                    type="button"
                    onClick={() => setReceiptFile(null)}
                    className="font-semibold text-teal-900 hover:underline dark:text-teal-300"
                  >
                    Quitar
                  </button>
                </span>
              )}
            </div>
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
              Registrar movimiento
            </button>
          </div>
        </form>
      </Modal>

      {!isCreateOpen && activeAccounts.length > 0 && (
        <MobileFab
          label="Acceso rápido: Añadir movimiento"
          onClick={openCreateModal}
        />
      )}

      {viewingTransaction && viewingTransaction.receiptId && onLoadReceipt && (
        <ReceiptViewerModal
          receiptId={viewingTransaction.receiptId}
          transactionTitle={
            viewingTransaction.description ||
            viewingTransaction.categoryName ||
            'Movimiento'
          }
          canMutate={viewingTransaction.canMutate}
          onLoadReceipt={onLoadReceipt}
          onReplaceReceipt={
            viewingTransaction.canMutate && onAttachReceipt
              ? async (file) => {
                  await onAttachReceipt(viewingTransaction.id, file);
                }
              : undefined
          }
          onDeleteReceipt={
            viewingTransaction.canMutate && onDeleteReceipt
              ? async (receiptId) => {
                  await onDeleteReceipt(receiptId);
                  setViewerTxId(null);
                }
              : undefined
          }
          onClose={() => setViewerTxId(null)}
        />
      )}

      <ConfirmDialog
        isOpen={pendingDeleteTx !== null}
        title="Eliminar movimiento"
        description={
          pendingDeleteTx
            ? (() => {
                const catLabel = pendingDeleteTx.categoryName
                  ? pendingDeleteTx.parentCategoryName
                    ? `${pendingDeleteTx.parentCategoryName} · ${pendingDeleteTx.categoryName}`
                    : pendingDeleteTx.categoryName
                  : null;
                const label =
                  pendingDeleteTx.description ||
                  catLabel ||
                  (pendingDeleteTx.type === 'transfer'
                    ? 'Transferencia'
                    : pendingDeleteTx.type === 'income'
                      ? 'Ingreso'
                      : 'Gasto');
                const amount =
                  pendingDeleteTx.type === 'expense'
                    ? `-${formatCents(pendingDeleteTx.amountCents, currency)}`
                    : pendingDeleteTx.type === 'income'
                      ? `+${formatCents(pendingDeleteTx.amountCents, currency)}`
                      : formatCents(pendingDeleteTx.amountCents, currency);
                const accountText =
                  pendingDeleteTx.type === 'transfer'
                    ? `${pendingDeleteTx.accountName} → ${pendingDeleteTx.counterpartAccountName}`
                    : pendingDeleteTx.accountName;
                return `Vas a eliminar "${label}" (${amount}, ${accountText}). Esta acción no se puede deshacer desde la aplicación.`;
              })()
            : ''
        }
        warning={
          pendingDeleteTx?.receiptId
            ? 'Este movimiento tiene un ticket adjunto que también se eliminará.'
            : undefined
        }
        confirmLabel="Eliminar movimiento"
        busy={busy}
        error={deleteError}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
      />
    </section>
  );
}
