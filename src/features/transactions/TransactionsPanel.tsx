import { useMemo, useState, type FormEvent } from 'react';
import {
  formatCents,
  formatCentsForInput,
  parseAmountToCents,
} from '../../shared/money/money';
import type { Account } from '../accounts/accountRepository';
import type { Category } from '../categories/categoryRepository';
import { buildCategoryTree } from '../categories/categoryService';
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
  onFiltersChange: (next: TransactionFilters) => void;
  onCreateTransaction: (payload: CreateTransactionFormPayload) => Promise<void>;
  onUpdateTransaction: (payload: UpdateTransactionFormPayload) => Promise<void>;
  onDeleteTransaction: (transactionId: string) => Promise<void>;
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
  onFiltersChange,
  onCreateTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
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

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAccountId, setEditAccountId] = useState('');
  const [editCounterpartId, setEditCounterpartId] = useState('');
  const [editAmountInput, setEditAmountInput] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editDescription, setEditDescription] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    setError(null);
    setFeedback(null);

    if (!effectiveAccountId) {
      setError('Crea primero al menos una cuenta activa para registrar movimientos.');
      return;
    }

    let amountCents: number;
    try {
      amountCents = parseAmountToCents(amountInput);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Importe inválido.');
      return;
    }

    if (amountCents <= 0) {
      setError('El importe del movimiento debe ser mayor que cero.');
      return;
    }

    if (type === 'transfer') {
      if (!effectiveCounterpartId || effectiveCounterpartId === effectiveAccountId) {
        setError('Necesitas al menos dos cuentas distintas para hacer una transferencia.');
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
      });
      setAmountInput('');
      setDescription('');
      setFeedback('Movimiento registrado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar el movimiento.');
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

  async function handleDelete(transactionId: string) {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onDeleteTransaction(transactionId);
      if (editingId === transactionId) {
        setEditingId(null);
      }
      setFeedback('Movimiento eliminado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el movimiento.');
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

  return (
    <section className="space-y-5">
      {activeAccounts.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {activeAccounts.map((acc) => (
            <div
              key={acc.id}
              className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-medium text-slate-700">
                  {acc.name}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                  {acc.visibility === 'shared' ? 'Compartida' : 'Personal'}
                </span>
              </div>
              <p className="mt-1 text-lg font-bold text-teal-800">
                {formatCents(balances[acc.id] ?? acc.initialBalanceCents, currency)}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Nuevo movimiento
        </h2>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
          >
            {error}
          </div>
        )}
        {feedback && <p className="mt-3 text-sm text-emerald-700">{feedback}</p>}

        {activeAccounts.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            Crea primero al menos una cuenta en la pestaña <strong>Cuentas</strong>{' '}
            para empezar a registrar gastos e ingresos.
          </p>
        ) : (
          <form onSubmit={handleCreate} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" noValidate>
            <div>
              <label
                htmlFor="tx-type"
                className="block text-xs font-medium text-slate-700"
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
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="expense">Gasto</option>
                <option value="income">Ingreso</option>
                <option value="transfer">Transferencia</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="tx-amount"
                className="block text-xs font-medium text-slate-700"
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
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="tx-date"
                className="block text-xs font-medium text-slate-700"
              >
                Fecha
              </label>
              <input
                id="tx-date"
                type="date"
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="tx-account"
                className="block text-xs font-medium text-slate-700"
              >
                {type === 'transfer' ? 'Cuenta origen' : 'Cuenta'}
              </label>
              <select
                id="tx-account"
                value={effectiveAccountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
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
                  className="block text-xs font-medium text-slate-700"
                >
                  Cuenta destino
                </label>
                <select
                  id="tx-counterpart"
                  value={effectiveCounterpartId}
                  onChange={(e) => setCounterpartAccountId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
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
                  className="block text-xs font-medium text-slate-700"
                >
                  Categoría
                </label>
                <select
                  id="tx-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Sin categoría</option>
                  {renderCategoryOptions(type)}
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="tx-description"
                className="block text-xs font-medium text-slate-700"
              >
                Descripción
              </label>
              <input
                id="tx-description"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej. Compra semanal"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60 sm:w-auto"
              >
                Registrar movimiento
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900">Historial</h3>
          <span className="text-xs font-medium text-slate-500">
            {transactions.length}{' '}
            {transactions.length === 1 ? 'movimiento' : 'movimientos'}
          </span>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label
              htmlFor="filter-account"
              className="block text-[11px] font-medium text-slate-600"
            >
              Filtrar por cuenta
            </label>
            <select
              id="filter-account"
              value={filters.accountId ?? ''}
              onChange={(e) => updateFilter('accountId', e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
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
              className="block text-[11px] font-medium text-slate-600"
            >
              Filtrar por tipo
            </label>
            <select
              id="filter-type"
              value={filters.type ?? ''}
              onChange={(e) =>
                updateFilter('type', e.target.value as TransactionType | '')
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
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
              className="block text-[11px] font-medium text-slate-600"
            >
              Filtrar por categoría
            </label>
            <select
              id="filter-category"
              value={filters.categoryId ?? ''}
              onChange={(e) => updateFilter('categoryId', e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">Todas las categorías</option>
              {renderCategoryOptions('all')}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-from"
              className="block text-[11px] font-medium text-slate-600"
            >
              Desde
            </label>
            <input
              id="filter-from"
              type="date"
              value={filters.fromDate ?? ''}
              onChange={(e) => updateFilter('fromDate', e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="filter-to"
              className="block text-[11px] font-medium text-slate-600"
            >
              Hasta
            </label>
            <input
              id="filter-to"
              type="date"
              value={filters.toDate ?? ''}
              onChange={(e) => updateFilter('toDate', e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            />
          </div>
        </div>

        {transactions.length === 0 ? (
          <p className="mt-5 text-sm text-slate-500">
            No hay movimientos que coincidan con los filtros actuales.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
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
                  ? 'font-semibold text-rose-700'
                  : tx.type === 'income'
                    ? 'font-semibold text-emerald-700'
                    : 'font-semibold text-sky-700';

              return (
                <li key={tx.id} className="py-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-900">
                          {titleText}
                        </span>
                        {categoryLabel && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                            {categoryLabel}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {tx.type === 'transfer'
                          ? `${tx.accountName} → ${tx.counterpartAccountName}`
                          : tx.accountName}{' '}
                        · {tx.transactionDate}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Registrado por {tx.createdByUserName} ·{' '}
                        {formatRecordedAt(tx.recordedAt)}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <span className={`text-sm ${amountClass}`}>
                        {amountDisplay}
                      </span>
                      {tx.canMutate && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            aria-label={`Editar ${titleText}`}
                            onClick={() => startEdit(tx)}
                            className="rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            aria-label={`Eliminar ${titleText}`}
                            disabled={busy}
                            onClick={() => handleDelete(tx.id)}
                            className="rounded-md border border-rose-200 px-2 py-0.5 text-xs text-rose-700 hover:bg-rose-50"
                          >
                            Eliminar
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <form
                      onSubmit={(e) => handleUpdate(e, tx)}
                      className="mt-3 grid gap-2 rounded-xl border border-teal-200 bg-teal-50/40 p-3 sm:grid-cols-3"
                      noValidate
                    >
                      <div>
                        <label
                          htmlFor={`edit-amount-${tx.id}`}
                          className="block text-xs font-medium text-slate-700"
                        >
                          Editar importe ({currency})
                        </label>
                        <input
                          id={`edit-amount-${tx.id}`}
                          type="text"
                          inputMode="decimal"
                          value={editAmountInput}
                          onChange={(e) => setEditAmountInput(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-date-${tx.id}`}
                          className="block text-xs font-medium text-slate-700"
                        >
                          Fecha
                        </label>
                        <input
                          id={`edit-date-${tx.id}`}
                          type="date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-desc-${tx.id}`}
                          className="block text-xs font-medium text-slate-700"
                        >
                          Descripción
                        </label>
                        <input
                          id={`edit-desc-${tx.id}`}
                          type="text"
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-acc-${tx.id}`}
                          className="block text-xs font-medium text-slate-700"
                        >
                          {tx.type === 'transfer' ? 'Cuenta origen' : 'Cuenta'}
                        </label>
                        <select
                          id={`edit-acc-${tx.id}`}
                          value={editAccountId}
                          onChange={(e) => setEditAccountId(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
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
                            className="block text-xs font-medium text-slate-700"
                          >
                            Cuenta destino
                          </label>
                          <select
                            id={`edit-counterpart-${tx.id}`}
                            value={editCounterpartId}
                            onChange={(e) => setEditCounterpartId(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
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
                            className="block text-xs font-medium text-slate-700"
                          >
                            Categoría
                          </label>
                          <select
                            id={`edit-cat-${tx.id}`}
                            value={editCategoryId}
                            onChange={(e) => setEditCategoryId(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                          >
                            <option value="">Sin categoría</option>
                            {renderCategoryOptions(tx.type)}
                          </select>
                        </div>
                      )}

                      <div className="flex items-end gap-2">
                        <button
                          type="submit"
                          disabled={busy}
                          className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                        >
                          Guardar movimiento
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-white"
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
    </section>
  );
}
