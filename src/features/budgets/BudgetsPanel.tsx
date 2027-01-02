import { useMemo, useState, type FormEvent } from 'react';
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
import type { BudgetPeriodType } from './budgetPeriod';
import type { BudgetProgress, BudgetStatus } from './budgetService';

export interface CreateBudgetFormPayload {
  name: string;
  limitCents: number;
  periodType: BudgetPeriodType;
  startDate: string;
  endDate: string | null;
  accountIds: string[];
  categoryIds: string[];
}

export interface UpdateBudgetFormPayload extends CreateBudgetFormPayload {
  budgetId: string;
}

export interface BudgetsPanelProps {
  currency: string;
  accounts: readonly Account[];
  categories: readonly Category[];
  budgets: readonly BudgetProgress[];
  referenceDate: string;
  onReferenceDateChange: (date: string) => void;
  onCreateBudget: (payload: CreateBudgetFormPayload) => Promise<void>;
  onUpdateBudget: (payload: UpdateBudgetFormPayload) => Promise<void>;
  onDeleteBudget: (budgetId: string) => Promise<void>;
}

const PERIOD_LABELS: Record<BudgetPeriodType, string> = {
  weekly: 'Semanal',
  biweekly: 'Quincenal',
  monthly: 'Mensual',
  yearly: 'Anual',
  custom: 'Personalizado',
};

const STATUS_META: Record<
  BudgetStatus,
  { label: string; pillClass: string; barClass: string }
> = {
  ok: {
    label: 'En control',
    pillClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200',
    barClass: 'bg-teal-600 dark:bg-teal-500',
  },
  warning: {
    label: 'Cerca del límite',
    pillClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200',
    barClass: 'bg-amber-500 dark:bg-amber-400',
  },
  exceeded: {
    label: 'Superado',
    pillClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200',
    barClass: 'bg-rose-600 dark:bg-rose-500',
  },
};

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toggleId(list: readonly string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

export function BudgetsPanel({
  currency,
  accounts,
  categories,
  budgets,
  referenceDate,
  onReferenceDateChange,
  onCreateBudget,
  onUpdateBudget,
  onDeleteBudget,
}: BudgetsPanelProps) {
  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.isArchived),
    [accounts],
  );
  const expenseCategoryTree = useMemo(() => {
    const activeExpense = categories.filter(
      (c) => !c.isArchived && c.kind === 'expense',
    );
    return buildCategoryTree(activeExpense);
  }, [categories]);

  // Estado formulario creación
  const [name, setName] = useState('');
  const [limitInput, setLimitInput] = useState('');
  const [periodType, setPeriodType] = useState<BudgetPeriodType>('monthly');
  const [startDate, setStartDate] = useState(getTodayIso);
  const [endDate, setEndDate] = useState('');
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);

  // Estado edición inline
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editLimitInput, setEditLimitInput] = useState('');
  const [editPeriodType, setEditPeriodType] = useState<BudgetPeriodType>('monthly');
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editAccountIds, setEditAccountIds] = useState<string[]>([]);
  const [editCategoryIds, setEditCategoryIds] = useState<string[]>([]);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [pendingDeleteBudget, setPendingDeleteBudget] =
    useState<BudgetProgress | null>(null);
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

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setFeedback(null);

    let limitCents: number;
    try {
      limitCents = parseAmountToCents(limitInput);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Límite inválido.');
      return;
    }

    setBusy(true);
    try {
      await onCreateBudget({
        name: name.trim(),
        limitCents,
        periodType,
        startDate,
        endDate: periodType === 'custom' ? endDate.trim() || null : null,
        accountIds: selectedAccountIds,
        categoryIds: selectedCategoryIds,
      });
      setName('');
      setLimitInput('');
      setEndDate('');
      setSelectedAccountIds([]);
      setSelectedCategoryIds([]);
      setCreateError(null);
      setIsCreateOpen(false);
      setFeedback('Presupuesto creado.');
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'No se pudo crear el presupuesto.',
      );
    } finally {
      setBusy(false);
    }
  }

  function startEdit(budget: BudgetProgress) {
    setEditingId(budget.id);
    setEditName(budget.name);
    setEditLimitInput(formatCentsForInput(budget.limitCents));
    setEditPeriodType(budget.periodType);
    setEditStartDate(budget.startDate);
    setEditEndDate(budget.endDate ?? '');
    setEditAccountIds([...budget.accountIds]);
    setEditCategoryIds([...budget.categoryIds]);
    setError(null);
    setFeedback(null);
  }

  async function handleUpdate(
    event: FormEvent<HTMLFormElement>,
    budget: BudgetProgress,
  ) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    let limitCents: number;
    try {
      limitCents = parseAmountToCents(editLimitInput);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Límite inválido.');
      return;
    }

    setBusy(true);
    try {
      await onUpdateBudget({
        budgetId: budget.id,
        name: editName.trim(),
        limitCents,
        periodType: editPeriodType,
        startDate: editStartDate,
        endDate: editPeriodType === 'custom' ? editEndDate.trim() || null : null,
        accountIds: editAccountIds,
        categoryIds: editCategoryIds,
      });
      setEditingId(null);
      setFeedback('Presupuesto actualizado.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo actualizar el presupuesto.',
      );
    } finally {
      setBusy(false);
    }
  }

  function requestDelete(budget: BudgetProgress) {
    setDeleteError(null);
    setError(null);
    setFeedback(null);
    setPendingDeleteBudget(budget);
  }

  function cancelDelete() {
    setDeleteError(null);
    setPendingDeleteBudget(null);
  }

  async function confirmDelete() {
    if (!pendingDeleteBudget) {
      return;
    }
    const targetId = pendingDeleteBudget.id;
    setDeleteError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onDeleteBudget(targetId);
      if (editingId === targetId) {
        setEditingId(null);
      }
      setPendingDeleteBudget(null);
      setFeedback('Presupuesto eliminado.');
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'No se pudo eliminar el presupuesto.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-6">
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
          Crea primero al menos una cuenta activa en la pestaña{' '}
          <strong>Cuentas</strong> para definir presupuestos.
        </div>
      )}

      {/* SEGUIMIENTO DE PRESUPUESTOS */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Seguimiento de presupuestos
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Seleccionar una categoría padre suma automáticamente todas sus
              subcategorías sin doble cómputo.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="budget-ref-date"
              className="text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              Fecha de consulta
            </label>
            <input
              id="budget-ref-date"
              type="date"
              value={referenceDate}
              onChange={(e) => {
                if (e.target.value) {
                  onReferenceDateChange(e.target.value);
                }
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => onReferenceDateChange(getTodayIso())}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Hoy
            </button>
            <button
              type="button"
              disabled={activeAccounts.length === 0}
              onClick={openCreateModal}
              className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 sm:text-sm"
            >
              + Nuevo presupuesto
            </button>
          </div>
        </div>

        {budgets.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
            Aún no hay presupuestos visibles. Pulsa «+ Nuevo presupuesto» para controlar tus gastos.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {budgets.map((budget) => {
              const meta = STATUS_META[budget.status];
              const clampedWidth = Math.min(100, Math.max(0, budget.percentUsed));
              const isEditing = editingId === budget.id;

              return (
                <article
                  key={budget.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {budget.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {PERIOD_LABELS[budget.periodType]} · {budget.periodStart} →{' '}
                          {budget.periodEnd}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                          {budget.visibility === 'shared' ? 'Compartido' : 'Personal'}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.pillClass}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3">
                      <div className="flex items-baseline justify-between text-xs tabular-nums">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatCents(budget.spentCents, currency)}{' '}
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            de {formatCents(budget.limitCents, currency)}
                          </span>
                        </span>
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {budget.percentUsed}%
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label={`Progreso de ${budget.name}`}
                        aria-valuenow={budget.percentUsed}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
                      >
                        <div
                          className={`h-full rounded-full transition-all ${meta.barClass}`}
                          style={{ width: `${clampedWidth}%` }}
                        />
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        {budget.remainingCents >= 0
                          ? `Restante: ${formatCents(budget.remainingCents, currency)}`
                          : `Excedido en ${formatCents(Math.abs(budget.remainingCents), currency)}`}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                      {budget.accountNames.map((accName) => (
                        <span
                          key={accName}
                          className="rounded-md bg-white px-2 py-0.5 text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700"
                        >
                          {accName}
                        </span>
                      ))}
                      {budget.categoryNames.map((catName) => (
                        <span
                          key={catName}
                          className="rounded-md bg-teal-50 px-2 py-0.5 text-teal-800 dark:bg-teal-950/70 dark:text-teal-200"
                        >
                          {catName}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-3 flex justify-end gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-700/70">
                    <button
                      type="button"
                      aria-label={`Editar presupuesto ${budget.name}`}
                      onClick={() => startEdit(budget)}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      aria-label={`Eliminar presupuesto ${budget.name}`}
                      disabled={busy}
                      onClick={() => requestDelete(budget)}
                      className="rounded-md border border-rose-200 bg-white px-2.5 py-1 text-xs text-rose-700 hover:bg-rose-50 disabled:opacity-60 dark:border-rose-900 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/50"
                    >
                      Eliminar
                    </button>
                  </div>

                  {isEditing && (
                    <form
                      onSubmit={(e) => handleUpdate(e, budget)}
                      className="mt-3 space-y-2 rounded-xl border border-teal-200 bg-teal-50/40 p-3 dark:border-teal-900 dark:bg-teal-950/30"
                      noValidate
                    >
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor={`edit-b-name-${budget.id}`}
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            Nombre
                          </label>
                          <input
                            id={`edit-b-name-${budget.id}`}
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`edit-b-limit-${budget.id}`}
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            Editar límite ({currency})
                          </label>
                          <input
                            id={`edit-b-limit-${budget.id}`}
                            type="text"
                            inputMode="decimal"
                            value={editLimitInput}
                            onChange={(e) => setEditLimitInput(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                        </div>
                      </div>

                      <div className="grid gap-2 sm:grid-cols-3">
                        <div>
                          <label
                            htmlFor={`edit-b-period-${budget.id}`}
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            Periodo
                          </label>
                          <select
                            id={`edit-b-period-${budget.id}`}
                            value={editPeriodType}
                            onChange={(e) =>
                              setEditPeriodType(e.target.value as BudgetPeriodType)
                            }
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          >
                            <option value="weekly">Semanal</option>
                            <option value="biweekly">Quincenal</option>
                            <option value="monthly">Mensual</option>
                            <option value="yearly">Anual</option>
                            <option value="custom">Personalizado</option>
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor={`edit-b-start-${budget.id}`}
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            Inicio
                          </label>
                          <input
                            id={`edit-b-start-${budget.id}`}
                            type="date"
                            value={editStartDate}
                            onChange={(e) => setEditStartDate(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                        </div>
                        {editPeriodType === 'custom' && (
                          <div>
                            <label
                              htmlFor={`edit-b-end-${budget.id}`}
                              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                            >
                              Fin
                            </label>
                            <input
                              id={`edit-b-end-${budget.id}`}
                              type="date"
                              value={editEndDate}
                              onChange={(e) => setEditEndDate(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="submit"
                          disabled={busy}
                          className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                          Guardar presupuesto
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
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL DE NUEVO PRESUPUESTO */}
      <Modal
        isOpen={isCreateOpen}
        title="Nuevo presupuesto"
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

        <form onSubmit={handleCreate} className="space-y-4" noValidate>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="budget-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Nombre del presupuesto
              </label>
              <input
                id="budget-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Gastos Casa"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor="budget-limit"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Límite de gasto ({currency})
              </label>
              <input
                id="budget-limit"
                type="text"
                inputMode="decimal"
                value={limitInput}
                onChange={(e) => setLimitInput(e.target.value)}
                placeholder="0,00"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor="budget-period"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Periodo del presupuesto
              </label>
              <select
                id="budget-period"
                value={periodType}
                onChange={(e) =>
                  setPeriodType(e.target.value as BudgetPeriodType)
                }
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="weekly">Semanal</option>
                <option value="biweekly">Quincenal</option>
                <option value="monthly">Mensual</option>
                <option value="yearly">Anual</option>
                <option value="custom">Personalizado</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="budget-start"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Fecha de inicio
              </label>
              <input
                id="budget-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            {periodType === 'custom' && (
              <div className="sm:col-span-2">
                <label
                  htmlFor="budget-end"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Fecha de fin
                </label>
                <input
                  id="budget-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            )}
          </div>

          <fieldset className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
            <legend className="px-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Cuentas incluidas (si incluyes alguna personal será privado)
            </legend>
            <div className="mt-2 flex flex-wrap gap-3">
              {activeAccounts.map((acc) => (
                <label
                  key={acc.id}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <input
                    type="checkbox"
                    checked={selectedAccountIds.includes(acc.id)}
                    onChange={() =>
                      setSelectedAccountIds((prev) => toggleId(prev, acc.id))
                    }
                  />
                  <span>
                    {acc.name}{' '}
                    <span className="text-slate-500 dark:text-slate-400">
                      ({acc.visibility === 'shared' ? 'compartida' : 'personal'})
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
            <legend className="px-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Categorías de gasto incluidas
            </legend>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {expenseCategoryTree.map((parent) => (
                <div
                  key={parent.id}
                  className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/60"
                >
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <input
                      type="checkbox"
                      checked={selectedCategoryIds.includes(parent.id)}
                      onChange={() =>
                        setSelectedCategoryIds((prev) =>
                          toggleId(prev, parent.id),
                        )
                      }
                    />
                    <span>{parent.name} (incluye subcategorías)</span>
                  </label>
                  {parent.children.length > 0 && (
                    <div className="mt-1.5 space-y-1 pl-5">
                      {parent.children.map((child) => (
                        <label
                          key={child.id}
                          className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300"
                        >
                          <input
                            type="checkbox"
                            checked={selectedCategoryIds.includes(child.id)}
                            onChange={() =>
                              setSelectedCategoryIds((prev) =>
                                toggleId(prev, child.id),
                              )
                            }
                          />
                          <span>{child.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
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
              Crear presupuesto
            </button>
          </div>
        </form>
      </Modal>

      {!isCreateOpen && activeAccounts.length > 0 && (
        <MobileFab
          label="Acceso rápido: Nuevo presupuesto"
          onClick={openCreateModal}
        />
      )}
      <ConfirmDialog
        isOpen={pendingDeleteBudget !== null}
        title="Eliminar presupuesto"
        description={
          pendingDeleteBudget
            ? `Vas a eliminar el presupuesto "${pendingDeleteBudget.name}". Los movimientos registrados no se eliminan.`
            : ''
        }
        confirmLabel="Eliminar presupuesto"
        busy={busy}
        error={deleteError}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
      />
    </section>
  );
}
