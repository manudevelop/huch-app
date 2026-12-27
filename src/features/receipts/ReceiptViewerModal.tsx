import { useEffect, useState, type ChangeEvent } from 'react';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import type { DecryptedReceipt } from './receiptService';

export interface ReceiptViewerModalProps {
  receiptId: string;
  transactionTitle: string;
  canMutate: boolean;
  onLoadReceipt: (receiptId: string) => Promise<DecryptedReceipt>;
  onReplaceReceipt?: (file: File) => Promise<void>;
  onDeleteReceipt?: (receiptId: string) => Promise<void>;
  onClose: () => void;
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  return `${kb.toFixed(1).replace('.', ',')} KB`;
}

export function ReceiptViewerModal({
  receiptId,
  transactionTitle,
  canMutate,
  onLoadReceipt,
  onReplaceReceipt,
  onDeleteReceipt,
  onClose,
}: ReceiptViewerModalProps) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<DecryptedReceipt | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    async function load() {
      setLoading(true);
      setError(null);
      setReceipt(null);
      setObjectUrl(null);
      try {
        const decrypted = await onLoadReceipt(receiptId);
        if (cancelled) {
          return;
        }
        const blob = new Blob([decrypted.bytes], {
          type: decrypted.metadata.mimeType,
        });
        createdUrl = URL.createObjectURL(blob);
        setReceipt(decrypted);
        setObjectUrl(createdUrl);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'No se pudo descifrar el ticket.',
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [receiptId, onLoadReceipt]);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !onReplaceReceipt) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onReplaceReceipt(file);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo reemplazar el ticket.',
      );
    } finally {
      setBusy(false);
    }
  }

  function requestDelete() {
    if (!onDeleteReceipt) {
      return;
    }
    setDeleteError(null);
    setIsConfirmDeleteOpen(true);
  }

  function cancelDelete() {
    setDeleteError(null);
    setIsConfirmDeleteOpen(false);
  }

  async function confirmDelete() {
    if (!onDeleteReceipt) {
      return;
    }
    setBusy(true);
    setDeleteError(null);
    try {
      await onDeleteReceipt(receiptId);
      setIsConfirmDeleteOpen(false);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'No se pudo eliminar el ticket.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Ticket de ${transactionTitle}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-slate-900">
              Ticket · {transactionTitle}
            </h3>
            {receipt && (
              <p className="text-xs text-slate-500">
                {receipt.metadata.mimeType} ·{' '}
                {formatByteSize(receipt.metadata.byteSize)}
                {receipt.metadata.width && receipt.metadata.height
                  ? ` · ${receipt.metadata.width} × ${receipt.metadata.height}`
                  : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Cerrar
          </button>
        </div>

        <div className="flex-1 overflow-auto bg-slate-50 p-4">
          {loading && (
            <p className="py-12 text-center text-sm text-slate-600">
              Descifrando ticket...
            </p>
          )}

          {!loading && error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {error}
            </div>
          )}

          {!loading && !error && objectUrl && (
            <img
              src={objectUrl}
              alt={`Ticket de ${transactionTitle}`}
              className="mx-auto max-h-[62dvh] rounded-xl border border-slate-200 bg-white object-contain shadow-xs"
            />
          )}
        </div>

        {canMutate && (onReplaceReceipt || onDeleteReceipt) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap gap-2">
              {onReplaceReceipt && (
                <>
                  <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                    Tomar foto
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      aria-label="Tomar foto para reemplazar ticket"
                      disabled={busy}
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                  <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                    Cambiar imagen
                    <input
                      type="file"
                      accept="image/*"
                      aria-label="Cambiar imagen del ticket"
                      disabled={busy}
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                </>
              )}
            </div>

            {onDeleteReceipt && (
              <button
                type="button"
                disabled={busy}
                onClick={requestDelete}
                className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
              >
                Eliminar ticket
              </button>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={isConfirmDeleteOpen}
        title="Eliminar ticket"
        description={`Vas a eliminar el ticket adjunto de "${transactionTitle}". El movimiento se conservará sin cambios.`}
        confirmLabel="Eliminar ticket"
        busy={busy}
        error={deleteError}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
      />
    </div>
  );
}
