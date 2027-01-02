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
import type {
  BusinessDayRule,
  CustomIntervalUnit,
  ScheduleRecurrence,
} from './scheduleCalculator';
import type {
  ScheduledTransactionType,
  VisibleScheduledRule,
} from './scheduledRepository';
import type { PendingOccurrence } from './scheduledService';

export interface CreateScheduledRuleFormPayload {
  type: ScheduledTransactionType;
  accountId: string;
  categoryId: string | null;
  name: string;
  expectedAmountCents: number;
  recurrence: ScheduleRecurrence;
  customIntervalValue: number | null;
  customIntervalUnit: CustomIntervalUnit | null;
  startDate: string;
  endDate: string | null;
  dateWindowDays: number;
  businessDayRule: BusinessDayRule;
  description: string;
}

export interface UpdateScheduledRuleFormPayload {
  ruleId: string;
  accountId: string;
  categoryId: string | null;
  name: string;
  expectedAmountCents: number;
  recurrence: ScheduleRecurrence;
  customIntervalValue: number | null;
  customIntervalUnit: CustomIntervalUnit | null;
  startDate: string;
  endDate: string | null;
  dateWindowDays: number;
  businessDayRule: BusinessDayRule;
  description: string;
}

export interface ConfirmPendingFormPayload {
  scheduledRuleId: string;
  occurrenceKey: string;
  amountCents: number;
  transactionDate: string;
  description: string;
  receiptFile: File | null;
}

export interface ScheduledPanelProps {
  currency: string;
  accounts: readonly Account[];
  categories: readonly Category[];
  rules: readonly VisibleScheduledRule[];
  pending: readonly PendingOccurrence[];
  horizonDays: number;
  onHorizonDaysChange: (days: number) => void;
  onCreateRule: (payload: CreateScheduledRuleFormPayload) => Promise<void>;
  onUpdateRule: (payload: UpdateScheduledRuleFormPayload) => Promise<void>;
  onToggleRuleActive: (ruleId: string, isActive: boolean) => Promise<void>;
  onDeleteRule: (ruleId: string) => Promise<void>;
  onConfirmOccurrence: (payload: ConfirmPendingFormPayload) => Promise<void>;
  onSkipOccurrence: (scheduledRuleId: string, occurrenceKey: string) => Promise<void>;
}

const RECURRENCE_LABELS: Record<ScheduleRecurrence, string> = {
  once: 'Puntual',
  weekly: 'Semanal',
  biweekly: 'Quincenal',
  monthly: 'Mensual',
  yearly: 'Anual',
  custom: 'Personalizado',
};

const CUSTOM_UNIT_LABELS: Record<CustomIntervalUnit, string> = {
  days: 'días',
  weeks: 'semanas',
  months: 'meses',
};

const BUSINESS_DAY_LABELS: Record<BusinessDayRule, string> = {
  none: 'Sin ajuste',
  next: 'Siguiente día hábil',
  previous: 'Día hábil anterior',
};

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function ScheduledPanel({
  currency,
  accounts,
  categories,
  rules,
  pending,
  horizonDays,
  onHorizonDaysChange,
  onCreateRule,
  onUpdateRule,
  onToggleRuleActive,
  onDeleteRule,
  onConfirmOccurrence,
  onSkipOccurrence,
}: ScheduledPanelProps) {
  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.isArchived),
    [accounts],
  );
  const activeCategories = useMemo(
    () => categories.filter((c) => !c.isArchived),
    [categories],
  );
  const categoryTreeByKind = useMemo(() => {
    const tree = buildCategoryTree(activeCategories);
    return {
      expense: tree.filter((n) => n.kind === 'expense'),
      income: tree.filter((n) => n.kind === 'income'),
    };
  }, [activeCategories]);

  // Estado de confirmación inline
  const [confirmingKey, setConfirmingKey] = useState<string | null>(null);
  const [confirmAmount, setConfirmAmount] = useState('');
  const [confirmDate, setConfirmDate] = useState('');
  const [confirmDescription, setConfirmDescription] = useState('');
  const [confirmReceiptFile, setConfirmReceiptFile] = useState<File | null>(null);

  // Estado del formulario de creación de regla
  const [type, setType] = useState<ScheduledTransactionType>('expense');
  const [accountId, setAccountId] = useState(activeAccounts[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [recurrence, setRecurrence] = useState<ScheduleRecurrence>('monthly');
  const [customIntervalValue, setCustomIntervalValue] = useState('2');
  const [customIntervalUnit, setCustomIntervalUnit] =
    useState<CustomIntervalUnit>('months');
  const [startDate, setStartDate] = useState(getTodayIso);
  const [endDate, setEndDate] = useState('');
  const [dateWindowDays, setDateWindowDays] = useState('0');
  const [businessDayRule, setBusinessDayRule] = useState<BusinessDayRule>('none');
  const [description, setDescription] = useState('');

  // Estado de edición de regla
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editAccountId, setEditAccountId] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editRecurrence, setEditRecurrence] = useState<ScheduleRecurrence>('monthly');
  const [editCustomValue, setEditCustomValue] = useState('2');
  const [editCustomUnit, setEditCustomUnit] = useState<CustomIntervalUnit>('months');
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editWindowDays, setEditWindowDays] = useState('0');
  const [editBusinessRule, setEditBusinessRule] = useState<BusinessDayRule>('none');
  const [editDescription, setEditDescription] = useState('');

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<
    | { kind: 'delete-rule'; rule: VisibleScheduledRule }
    | { kind: 'skip-occurrence'; occurrence: PendingOccurrence }
    | null
  >(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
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

  const effectiveAccountId = activeAccounts.some((a) => a.id === accountId)
    ? accountId
    : (activeAccounts[0]?.id ?? '');

  function renderCategoryOptions(kind: ScheduledTransactionType) {
    return categoryTreeByKind[kind].map((parent) => (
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

  function openConfirm(occ: PendingOccurrence) {
    setConfirmingKey(occ.occurrenceId);
    setConfirmAmount(formatCentsForInput(occ.expectedAmountCents));
    setConfirmDate(occ.expectedDate);
    setConfirmDescription(occ.description || occ.name);
    setConfirmReceiptFile(null);
    setError(null);
    setFeedback(null);
  }

  function handleConfirmFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    setConfirmReceiptFile(file);
  }

  async function handleConfirmSubmit(
    event: FormEvent<HTMLFormElement>,
    occ: PendingOccurrence,
  ) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    let amountCents: number;
    try {
      amountCents = parseAmountToCents(confirmAmount);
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
      await onConfirmOccurrence({
        scheduledRuleId: occ.scheduledRuleId,
        occurrenceKey: occ.occurrenceKey,
        amountCents,
        transactionDate: confirmDate,
        description: confirmDescription.trim(),
        receiptFile: confirmReceiptFile,
      });
      setConfirmingKey(null);
      setConfirmReceiptFile(null);
      setFeedback('Pendiente confirmado y registrado en Movimientos.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo confirmar el pendiente.',
      );
    } finally {
      setBusy(false);
    }
  }

  function requestSkip(occ: PendingOccurrence) {
    setConfirmError(null);
    setError(null);
    setFeedback(null);
    setPendingAction({ kind: 'skip-occurrence', occurrence: occ });
  }

  function requestDeleteRule(rule: VisibleScheduledRule) {
    setConfirmError(null);
    setError(null);
    setFeedback(null);
    setPendingAction({ kind: 'delete-rule', rule });
  }

  function cancelPendingAction() {
    setConfirmError(null);
    setPendingAction(null);
  }

  async function confirmPendingAction() {
    if (!pendingAction) {
      return;
    }
    setConfirmError(null);
    setFeedback(null);
    setBusy(true);
    try {
      if (pendingAction.kind === 'skip-occurrence') {
        const occ = pendingAction.occurrence;
        await onSkipOccurrence(occ.scheduledRuleId, occ.occurrenceKey);
        if (confirmingKey === occ.occurrenceId) {
          setConfirmingKey(null);
        }
        setPendingAction(null);
        setFeedback('Pendiente omitido.');
      } else {
        const ruleId = pendingAction.rule.id;
        await onDeleteRule(ruleId);
        if (editingRuleId === ruleId) {
          setEditingRuleId(null);
        }
        setPendingAction(null);
        setFeedback('Planificación eliminada.');
      }
    } catch (err) {
      setConfirmError(
        err instanceof Error
          ? err.message
          : pendingAction.kind === 'skip-occurrence'
            ? 'No se pudo omitir el pendiente.'
            : 'No se pudo eliminar la planificación.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setFeedback(null);

    if (!effectiveAccountId) {
      setCreateError('Crea primero al menos una cuenta activa para planificar.');
      return;
    }

    let expectedAmountCents: number;
    try {
      expectedAmountCents = parseAmountToCents(amountInput);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Importe orientativo inválido.',
      );
      return;
    }

    const parsedWindow = Number.parseInt(dateWindowDays || '0', 10);
    const parsedCustomValue =
      recurrence === 'custom'
        ? Number.parseInt(customIntervalValue, 10)
        : null;

    setBusy(true);
    try {
      await onCreateRule({
        type,
        accountId: effectiveAccountId,
        categoryId: categoryId || null,
        name: name.trim(),
        expectedAmountCents,
        recurrence,
        customIntervalValue:
          recurrence === 'custom' && Number.isFinite(parsedCustomValue)
            ? parsedCustomValue
            : null,
        customIntervalUnit: recurrence === 'custom' ? customIntervalUnit : null,
        startDate,
        endDate: endDate.trim() || null,
        dateWindowDays: Number.isFinite(parsedWindow) ? parsedWindow : 0,
        businessDayRule,
        description: description.trim(),
      });
      setName('');
      setAmountInput('');
      setDescription('');
      setEndDate('');
      setDateWindowDays('0');
      setCreateError(null);
      setIsCreateOpen(false);
      setFeedback('Planificación guardada (pendiente de confirmación manual).');
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'No se pudo crear la planificación.',
      );
    } finally {
      setBusy(false);
    }
  }

  function startEditRule(rule: VisibleScheduledRule) {
    setEditingRuleId(rule.id);
    setEditName(rule.name);
    setEditAmount(formatCentsForInput(rule.expectedAmountCents));
    setEditAccountId(rule.accountId);
    setEditCategoryId(rule.categoryId ?? '');
    setEditRecurrence(rule.recurrence);
    setEditCustomValue(String(rule.customIntervalValue ?? 2));
    setEditCustomUnit(rule.customIntervalUnit ?? 'months');
    setEditStartDate(rule.startDate);
    setEditEndDate(rule.endDate ?? '');
    setEditWindowDays(String(rule.dateWindowDays));
    setEditBusinessRule(rule.businessDayRule);
    setEditDescription(rule.description);
    setError(null);
    setFeedback(null);
  }

  async function handleUpdateRuleSubmit(
    event: FormEvent<HTMLFormElement>,
    rule: VisibleScheduledRule,
  ) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    let expectedAmountCents: number;
    try {
      expectedAmountCents = parseAmountToCents(editAmount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Importe orientativo inválido.');
      return;
    }

    const parsedWindow = Number.parseInt(editWindowDays || '0', 10);
    const parsedCustomValue =
      editRecurrence === 'custom' ? Number.parseInt(editCustomValue, 10) : null;

    setBusy(true);
    try {
      await onUpdateRule({
        ruleId: rule.id,
        accountId: editAccountId,
        categoryId: editCategoryId || null,
        name: editName.trim(),
        expectedAmountCents,
        recurrence: editRecurrence,
        customIntervalValue:
          editRecurrence === 'custom' && Number.isFinite(parsedCustomValue)
            ? parsedCustomValue
            : null,
        customIntervalUnit: editRecurrence === 'custom' ? editCustomUnit : null,
        startDate: editStartDate,
        endDate: editEndDate.trim() || null,
        dateWindowDays: Number.isFinite(parsedWindow) ? parsedWindow : 0,
        businessDayRule: editBusinessRule,
        description: editDescription.trim(),
      });
      setEditingRuleId(null);
      setFeedback('Planificación actualizada.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo actualizar la planificación.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleActive(rule: VisibleScheduledRule) {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onToggleRuleActive(rule.id, !rule.isActive);
      setFeedback(rule.isActive ? 'Planificación pausada.' : 'Planificación reactivada.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo cambiar el estado de la planificación.',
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
          <strong>Cuentas</strong> para planificar gastos o ingresos.
        </div>
      )}

      {/* ZONA DEDICADA DE PENDIENTES */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Pendientes por confirmar
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ningún movimiento planificado se contabiliza automáticamente; confirma
              con importe y fecha reales u omite cada ocurrencia.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="pending-horizon"
              className="text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              Horizonte
            </label>
            <select
              id="pending-horizon"
              value={String(horizonDays)}
              onChange={(e) => onHorizonDaysChange(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="0">Solo vencidos y hoy</option>
              <option value="7">Próximos 7 días</option>
              <option value="30">Próximos 30 días</option>
              <option value="90">Próximos 90 días</option>
            </select>
            <button
              type="button"
              disabled={activeAccounts.length === 0}
              onClick={openCreateModal}
              className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 sm:text-sm"
            >
              + Nueva planificación
            </button>
          </div>
        </div>

        {pending.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
            No tienes movimientos pendientes en este horizonte.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {pending.map((occ) => {
              const isConfirming = confirmingKey === occ.occurrenceId;
              const dateRangeLabel = occ.expectedEndDate
                ? `${occ.expectedDate} → ${occ.expectedEndDate}`
                : occ.expectedDate;
              const categoryLabel = occ.categoryName
                ? occ.parentCategoryName
                  ? `${occ.parentCategoryName} · ${occ.categoryName}`
                  : occ.categoryName
                : null;
              const amountText =
                occ.type === 'expense'
                  ? `-${formatCents(occ.expectedAmountCents, currency)}`
                  : `+${formatCents(occ.expectedAmountCents, currency)}`;

              return (
                <li key={occ.occurrenceId} className="py-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {occ.name}
                        </span>
                        {occ.isOverdue && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-200">
                            Vencido
                          </span>
                        )}
                        {categoryLabel && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {categoryLabel}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                        {occ.accountName} · Fecha orientativa: {dateRangeLabel}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <span
                        className={
                          occ.type === 'expense'
                            ? 'text-sm font-semibold tabular-nums text-rose-700 dark:text-rose-400'
                            : 'text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400'
                        }
                      >
                        {amountText}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          aria-label={`Confirmar ${occ.name}`}
                          disabled={busy}
                          onClick={() => openConfirm(occ)}
                          className="rounded-md bg-teal-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          aria-label={`Omitir ${occ.name}`}
                          disabled={busy}
                          onClick={() => requestSkip(occ)}
                          className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Omitir
                        </button>
                      </div>
                    </div>
                  </div>

                  {isConfirming && (
                    <form
                      onSubmit={(e) => handleConfirmSubmit(e, occ)}
                      className="mt-3 grid gap-2 rounded-xl border border-teal-200 bg-teal-50/40 p-3 dark:border-teal-900 dark:bg-teal-950/30 sm:grid-cols-3"
                      noValidate
                    >
                      <div>
                        <label
                          htmlFor={`confirm-amount-${occ.occurrenceId}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Importe real ({currency})
                        </label>
                        <input
                          id={`confirm-amount-${occ.occurrenceId}`}
                          type="text"
                          inputMode="decimal"
                          value={confirmAmount}
                          onChange={(e) => setConfirmAmount(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`confirm-date-${occ.occurrenceId}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Fecha real
                        </label>
                        <input
                          id={`confirm-date-${occ.occurrenceId}`}
                          type="date"
                          value={confirmDate}
                          onChange={(e) => setConfirmDate(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`confirm-desc-${occ.occurrenceId}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Descripción
                        </label>
                        <input
                          id={`confirm-desc-${occ.occurrenceId}`}
                          type="text"
                          value={confirmDescription}
                          onChange={(e) => setConfirmDescription(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          Ticket (opcional):
                        </span>
                        <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                          Tomar foto
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            aria-label="Tomar foto ticket al confirmar"
                            onChange={handleConfirmFileSelect}
                            className="sr-only"
                          />
                        </label>
                        <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                          Elegir imagen
                          <input
                            type="file"
                            accept="image/*"
                            aria-label="Elegir ticket al confirmar"
                            onChange={handleConfirmFileSelect}
                            className="sr-only"
                          />
                        </label>
                        {confirmReceiptFile && (
                          <span className="rounded-full bg-teal-100 px-2 py-0.5 text-xs text-teal-900 dark:bg-teal-950/70 dark:text-teal-200">
                            {confirmReceiptFile.name}
                          </span>
                        )}
                      </div>

                      <div className="flex gap-2 sm:col-span-3">
                        <button
                          type="submit"
                          disabled={busy}
                          className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                          Guardar confirmación
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingKey(null)}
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

      {/* MODAL DE NUEVA PLANIFICACIÓN */}
      <Modal
        isOpen={isCreateOpen}
        title="Nueva planificación"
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

        <form
          onSubmit={handleCreateRule}
          className="grid gap-3 sm:grid-cols-2"
          noValidate
        >
          <div>
            <label
              htmlFor="sched-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Nombre de la planificación
            </label>
            <input
              id="sched-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Alquiler, Electricidad..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor="sched-type"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Tipo de planificación
            </label>
            <select
              id="sched-type"
              value={type}
              onChange={(e) => {
                setType(e.target.value as ScheduledTransactionType);
                setCategoryId('');
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="expense">Gasto</option>
              <option value="income">Ingreso</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="sched-amount"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Importe orientativo ({currency})
            </label>
            <input
              id="sched-amount"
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
              htmlFor="sched-account"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Cuenta de la planificación
            </label>
            <select
              id="sched-account"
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

          <div>
            <label
              htmlFor="sched-category"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Categoría de la planificación
            </label>
            <select
              id="sched-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Sin categoría</option>
              {renderCategoryOptions(type)}
            </select>
          </div>

          <div>
            <label
              htmlFor="sched-recurrence"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Periodicidad
            </label>
            <select
              id="sched-recurrence"
              value={recurrence}
              onChange={(e) =>
                setRecurrence(e.target.value as ScheduleRecurrence)
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="once">Puntual</option>
              <option value="weekly">Semanal</option>
              <option value="biweekly">Quincenal</option>
              <option value="monthly">Mensual</option>
              <option value="yearly">Anual</option>
              <option value="custom">Personalizado</option>
            </select>
          </div>

          {recurrence === 'custom' && (
            <>
              <div>
                <label
                  htmlFor="sched-custom-value"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Cada cuántos
                </label>
                <input
                  id="sched-custom-value"
                  type="number"
                  min="1"
                  value={customIntervalValue}
                  onChange={(e) => setCustomIntervalValue(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="sched-custom-unit"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Unidad personalizada
                </label>
                <select
                  id="sched-custom-unit"
                  value={customIntervalUnit}
                  onChange={(e) =>
                    setCustomIntervalUnit(e.target.value as CustomIntervalUnit)
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="days">Días</option>
                  <option value="weeks">Semanas</option>
                  <option value="months">Meses</option>
                </select>
              </div>
            </>
          )}

          <div>
            <label
              htmlFor="sched-start"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Fecha de inicio
            </label>
            <input
              id="sched-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="sched-end"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Fecha de fin (opcional)
            </label>
            <input
              id="sched-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="sched-window"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Ventana orientativa (días)
            </label>
            <input
              id="sched-window"
              type="number"
              min="0"
              value={dateWindowDays}
              onChange={(e) => setDateWindowDays(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="sched-business-day"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Días hábiles (excluye fines de semana)
            </label>
            <select
              id="sched-business-day"
              value={businessDayRule}
              onChange={(e) =>
                setBusinessDayRule(e.target.value as BusinessDayRule)
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="none">Sin ajuste</option>
              <option value="next">Mover al lunes siguiente</option>
              <option value="previous">Mover al viernes anterior</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="sched-desc"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Nota orientativa (opcional)
            </label>
            <input
              id="sched-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej. Se cobra entre el día 1 y el 5"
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
              Crear planificación
            </button>
          </div>
        </form>
      </Modal>

      {!isCreateOpen && activeAccounts.length > 0 && (
        <MobileFab
          label="Acceso rápido: Nueva planificación"
          onClick={openCreateModal}
        />
      )}

      {/* LISTADO DE REGLAS PLANIFICADAS */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Reglas planificadas
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {rules.length} {rules.length === 1 ? 'regla' : 'reglas'}
          </span>
        </div>

        {rules.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
            Aún no hay gastos ni ingresos planificados.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {rules.map((rule) => {
              const isEditing = editingRuleId === rule.id;
              const recLabel =
                rule.recurrence === 'custom' &&
                rule.customIntervalValue &&
                rule.customIntervalUnit
                  ? `Cada ${rule.customIntervalValue} ${CUSTOM_UNIT_LABELS[rule.customIntervalUnit]}`
                  : RECURRENCE_LABELS[rule.recurrence];

              return (
                <li key={rule.id} className="py-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {rule.name}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {recLabel}
                        </span>
                        {!rule.isActive && (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                            Pausada
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                        {rule.accountName} · Desde {rule.startDate}
                        {rule.endDate ? ` hasta ${rule.endDate}` : ''}
                        {rule.dateWindowDays > 0
                          ? ` · Ventana +${rule.dateWindowDays}d`
                          : ''}
                        {rule.businessDayRule !== 'none'
                          ? ` · ${BUSINESS_DAY_LABELS[rule.businessDayRule]}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <span
                        className={
                          rule.type === 'expense'
                            ? 'text-sm font-semibold tabular-nums text-rose-700 dark:text-rose-400'
                            : 'text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400'
                        }
                      >
                        {rule.type === 'expense' ? '-' : '+'}
                        {formatCents(rule.expectedAmountCents, currency)}
                      </span>
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          aria-label={`Editar planificación ${rule.name}`}
                          onClick={() => startEditRule(rule)}
                          className="rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          aria-label={
                            rule.isActive
                              ? `Pausar ${rule.name}`
                              : `Reactivar ${rule.name}`
                          }
                          disabled={busy}
                          onClick={() => handleToggleActive(rule)}
                          className="rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          {rule.isActive ? 'Pausar' : 'Reactivar'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Eliminar planificación ${rule.name}`}
                          disabled={busy}
                          onClick={() => requestDeleteRule(rule)}
                          className="rounded-md border border-rose-200 px-2 py-0.5 text-xs text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/50"
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                  </div>

                  {isEditing && (
                    <form
                      onSubmit={(e) => handleUpdateRuleSubmit(e, rule)}
                      className="mt-3 grid gap-2 rounded-xl border border-teal-200 bg-teal-50/40 p-3 dark:border-teal-900 dark:bg-teal-950/30 sm:grid-cols-3"
                      noValidate
                    >
                      <div>
                        <label
                          htmlFor={`edit-rule-name-${rule.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Nombre
                        </label>
                        <input
                          id={`edit-rule-name-${rule.id}`}
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-rule-amount-${rule.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Importe ({currency})
                        </label>
                        <input
                          id={`edit-rule-amount-${rule.id}`}
                          type="text"
                          inputMode="decimal"
                          value={editAmount}
                          onChange={(e) => setEditAmount(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-rule-account-${rule.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Cuenta
                        </label>
                        <select
                          id={`edit-rule-account-${rule.id}`}
                          value={editAccountId}
                          onChange={(e) => setEditAccountId(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          {activeAccounts.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              {acc.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-rule-cat-${rule.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Categoría
                        </label>
                        <select
                          id={`edit-rule-cat-${rule.id}`}
                          value={editCategoryId}
                          onChange={(e) => setEditCategoryId(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          <option value="">Sin categoría</option>
                          {renderCategoryOptions(rule.type)}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-rule-rec-${rule.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Periodicidad
                        </label>
                        <select
                          id={`edit-rule-rec-${rule.id}`}
                          value={editRecurrence}
                          onChange={(e) =>
                            setEditRecurrence(e.target.value as ScheduleRecurrence)
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          <option value="once">Puntual</option>
                          <option value="weekly">Semanal</option>
                          <option value="biweekly">Quincenal</option>
                          <option value="monthly">Mensual</option>
                          <option value="yearly">Anual</option>
                          <option value="custom">Personalizado</option>
                        </select>
                      </div>

                      {editRecurrence === 'custom' && (
                        <>
                          <div>
                            <label
                              htmlFor={`edit-rule-cv-${rule.id}`}
                              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                            >
                              Intervalo
                            </label>
                            <input
                              id={`edit-rule-cv-${rule.id}`}
                              type="number"
                              min="1"
                              value={editCustomValue}
                              onChange={(e) => setEditCustomValue(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`edit-rule-cu-${rule.id}`}
                              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                            >
                              Unidad
                            </label>
                            <select
                              id={`edit-rule-cu-${rule.id}`}
                              value={editCustomUnit}
                              onChange={(e) =>
                                setEditCustomUnit(e.target.value as CustomIntervalUnit)
                              }
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            >
                              <option value="days">Días</option>
                              <option value="weeks">Semanas</option>
                              <option value="months">Meses</option>
                            </select>
                          </div>
                        </>
                      )}

                      <div>
                        <label
                          htmlFor={`edit-rule-start-${rule.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Inicio
                        </label>
                        <input
                          id={`edit-rule-start-${rule.id}`}
                          type="date"
                          value={editStartDate}
                          onChange={(e) => setEditStartDate(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-rule-end-${rule.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Fin
                        </label>
                        <input
                          id={`edit-rule-end-${rule.id}`}
                          type="date"
                          value={editEndDate}
                          onChange={(e) => setEditEndDate(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-rule-win-${rule.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Ventana (días)
                        </label>
                        <input
                          id={`edit-rule-win-${rule.id}`}
                          type="number"
                          min="0"
                          value={editWindowDays}
                          onChange={(e) => setEditWindowDays(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-rule-bd-${rule.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Días hábiles
                        </label>
                        <select
                          id={`edit-rule-bd-${rule.id}`}
                          value={editBusinessRule}
                          onChange={(e) =>
                            setEditBusinessRule(e.target.value as BusinessDayRule)
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          <option value="none">Sin ajuste</option>
                          <option value="next">Lunes siguiente</option>
                          <option value="previous">Viernes anterior</option>
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`edit-rule-desc-${rule.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Nota
                        </label>
                        <input
                          id={`edit-rule-desc-${rule.id}`}
                          type="text"
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div className="flex items-end gap-2 sm:col-span-3">
                        <button
                          type="submit"
                          disabled={busy}
                          className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                          Guardar cambios
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingRuleId(null)}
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
      <ConfirmDialog
        isOpen={pendingAction !== null}
        title={
          pendingAction?.kind === 'skip-occurrence'
            ? 'Omitir pendiente'
            : 'Eliminar planificación'
        }
        description={
          pendingAction?.kind === 'skip-occurrence'
            ? `Vas a omitir "${pendingAction.occurrence.name}" (fecha orientativa: ${pendingAction.occurrence.expectedDate}). Esta ocurrencia no se registrará ni volverá a aparecer como pendiente.`
            : pendingAction?.kind === 'delete-rule'
              ? `Vas a eliminar la planificación "${pendingAction.rule.name}". Los movimientos ya confirmados se conservan en el historial.`
              : ''
        }
        confirmLabel={
          pendingAction?.kind === 'skip-occurrence'
            ? 'Omitir pendiente'
            : 'Eliminar planificación'
        }
        busy={busy}
        error={confirmError}
        onConfirm={confirmPendingAction}
        onCancel={cancelPendingAction}
      />
    </section>
  );
}
