import { useState } from 'react';
import { formatCents } from '../../shared/money/money';
import { Modal } from '../../shared/ui/Modal';
import type {
  AccountSyncPayload,
  BudgetSyncPayload,
  CategorySyncPayload,
  HouseholdSyncPayload,
  ReceiptSyncPayload,
  ScheduledOccurrenceSyncPayload,
  ScheduledRuleSyncPayload,
  SyncConflict,
  SyncConflictChoice,
  SyncConflictPayload,
  SyncEntityType,
  TransactionSyncPayload,
  UserSyncPayload,
} from './syncTypes';

export interface SyncConflictsModalProps {
  isOpen: boolean;
  currency: string;
  conflicts: readonly SyncConflict[];
  onResolveConflict: (
    conflictId: string,
    choice: SyncConflictChoice,
  ) => Promise<void>;
  onClose: () => void;
}

const ENTITY_LABELS: Record<SyncEntityType, string> = {
  household: 'Hogar',
  user: 'Miembro',
  account: 'Cuenta',
  category: 'Categoría',
  transaction: 'Movimiento',
  receipt: 'Ticket',
  scheduled_rule: 'Planificación',
  scheduled_occurrence: 'Ocurrencia planificada',
  budget: 'Presupuesto',
};

function renderPayloadLines(
  entityType: SyncEntityType,
  payload: SyncConflictPayload,
  currency: string,
): string[] {
  switch (entityType) {
    case 'transaction': {
      const t = payload as TransactionSyncPayload;
      const lines = [
        t.description || (t.type === 'transfer' ? 'Transferencia' : t.type === 'income' ? 'Ingreso' : 'Gasto'),
        `Importe: ${formatCents(t.amountCents, currency)}`,
        `Fecha: ${t.transactionDate}`,
      ];
      if (t.isDeleted) {
        lines.push('Estado: Eliminado');
      }
      return lines;
    }
    case 'scheduled_occurrence': {
      const occ = payload as ScheduledOccurrenceSyncPayload;
      const lines = [
        `Fecha nominal: ${occ.occurrenceKey}`,
        `Estado: ${occ.status === 'confirmed' ? 'Confirmado' : 'Omitido'}`,
      ];
      if (occ.status === 'confirmed' && payload.linkedTransaction) {
        lines.push(
          `Importe: ${formatCents(payload.linkedTransaction.amountCents, currency)}`,
        );
        lines.push(`Fecha real: ${payload.linkedTransaction.transactionDate}`);
        if (payload.linkedTransaction.description) {
          lines.push(`Descripción: ${payload.linkedTransaction.description}`);
        }
      }
      return lines;
    }
    case 'account': {
      const a = payload as AccountSyncPayload;
      return [
        a.name,
        `Saldo inicial: ${formatCents(a.initialBalanceCents, currency)}`,
        a.isArchived ? 'Estado: Archivada' : 'Estado: Activa',
      ];
    }
    case 'budget': {
      const b = payload as BudgetSyncPayload;
      return [
        b.name,
        `Límite: ${formatCents(b.limitCents, currency)}`,
        `Inicio: ${b.startDate}`,
        b.isDeleted ? 'Estado: Eliminado' : 'Estado: Activo',
      ];
    }
    case 'scheduled_rule': {
      const sr = payload as ScheduledRuleSyncPayload;
      return [
        sr.name,
        `Importe orientativo: ${formatCents(sr.expectedAmountCents, currency)}`,
        `Inicio: ${sr.startDate}`,
        sr.isDeleted
          ? 'Estado: Eliminada'
          : sr.isActive
            ? 'Estado: Activa'
            : 'Estado: Pausada',
      ];
    }
    case 'category': {
      const c = payload as CategorySyncPayload;
      return [c.name, c.isArchived ? 'Estado: Archivada' : 'Estado: Activa'];
    }
    case 'receipt': {
      const r = payload as ReceiptSyncPayload;
      return [
        `Formato: ${r.mimeType}`,
        r.isDeleted ? 'Estado: Eliminado' : 'Estado: Activo',
      ];
    }
    case 'user': {
      const u = payload as UserSyncPayload;
      return [u.name, u.isActive ? 'Estado: Activo' : 'Estado: Inactivo'];
    }
    case 'household': {
      const h = payload as HouseholdSyncPayload;
      return [h.name, `Moneda: ${h.currency}`];
    }
  }
}

export function SyncConflictsModal({
  isOpen,
  currency,
  conflicts,
  onResolveConflict,
  onClose,
}: SyncConflictsModalProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleChoose(conflictId: string, choice: SyncConflictChoice) {
    setError(null);
    setBusyId(conflictId);
    try {
      await onResolveConflict(conflictId, choice);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo resolver el conflicto seleccionado.',
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      title="Conflictos de sincronización"
      onClose={onClose}
      disableClose={busyId !== null}
      maxWidthClass="max-w-3xl"
    >
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {conflicts.length === 0 ? (
        <div className="space-y-4 py-4 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            No quedan conflictos pendientes de resolver.
          </p>
        </div>
      ) : (
        <ul className="space-y-4">
          {conflicts.map((conflict) => {
            const isBusy = busyId === conflict.id;
            const localLines = renderPayloadLines(
              conflict.entityType,
              conflict.localPayload,
              currency,
            );
            const remoteLines = renderPayloadLines(
              conflict.entityType,
              conflict.remotePayload,
              currency,
            );

            return (
              <li
                key={conflict.id}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/50"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-semibold text-teal-900 dark:bg-teal-950/70 dark:text-teal-200">
                    {ENTITY_LABELS[conflict.entityType]}
                  </span>
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950/70 dark:text-amber-200">
                    {conflict.reason === 'deterministic_occurrence_collision'
                      ? 'Colisión de pendiente (UUIDv5)'
                      : 'Edición concurrente'}
                  </span>
                  {conflict.visibility === 'personal' && (
                    <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                      Personal
                    </span>
                  )}
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-900">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Versión local
                      </p>
                      <ul className="mt-2 space-y-1 text-sm text-slate-800 dark:text-slate-200">
                        {localLines.map((line, idx) => (
                          <li key={idx} className={idx === 0 ? 'font-medium' : ''}>
                            {line}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleChoose(conflict.id, 'local')}
                      className="mt-3 w-full rounded-xl bg-teal-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
                    >
                      Elegir versión local
                    </button>
                  </div>

                  <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-900">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Versión remota
                      </p>
                      <ul className="mt-2 space-y-1 text-sm text-slate-800 dark:text-slate-200">
                        {remoteLines.map((line, idx) => (
                          <li key={idx} className={idx === 0 ? 'font-medium' : ''}>
                            {line}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleChoose(conflict.id, 'remote')}
                      className="mt-3 w-full rounded-xl border border-teal-700 bg-white px-3 py-2 text-xs font-semibold text-teal-800 transition hover:bg-teal-50 disabled:opacity-60 dark:border-teal-500 dark:bg-slate-900 dark:text-teal-300 dark:hover:bg-teal-950/50"
                    >
                      Elegir versión remota
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
