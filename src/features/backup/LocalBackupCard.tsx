import { useState, type FormEvent } from 'react';
import { Modal } from '../../shared/ui/Modal';
import { MasterKeyLockedError } from '../receipts/receiptService';

export interface LocalBackupCardProps {
  householdName: string;
  masterKeyUnlocked: boolean;
  onDownloadBackup: () => Promise<void>;
  onUnlockMasterKey: (passphrase: string) => Promise<boolean>;
  onRestoreBackup: (file: File, masterPassphrase: string) => Promise<void>;
}

export function LocalBackupCard({
  householdName,
  masterKeyUnlocked,
  onDownloadBackup,
  onUnlockMasterKey,
  onRestoreBackup,
}: LocalBackupCardProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [needsUnlock, setNeedsUnlock] = useState(!masterKeyUnlocked);
  const [unlockPassphrase, setUnlockPassphrase] = useState('');

  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [preBackupBusy, setPreBackupBusy] = useState(false);
  const [preBackupFeedback, setPreBackupFeedback] = useState<string | null>(null);

  async function handleExportClick() {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onDownloadBackup();
      setNeedsUnlock(false);
      setFeedback(
        'Copia de seguridad descargada (.huchbackup). Necesitarás la clave maestra del hogar para restaurarla.',
      );
    } catch (err) {
      if (err instanceof MasterKeyLockedError) {
        setNeedsUnlock(true);
        setError(
          'Desbloquea la clave maestra del hogar para cifrar y descargar la copia de seguridad.',
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudo generar la copia de seguridad.',
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlockSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      const ok = await onUnlockMasterKey(unlockPassphrase);
      if (!ok) {
        setError('La clave maestra introducida no es correcta.');
        return;
      }
      setUnlockPassphrase('');
      setNeedsUnlock(false);
      await onDownloadBackup();
      setFeedback(
        'Copia de seguridad descargada (.huchbackup). Necesitarás la clave maestra del hogar para restaurarla.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo desbloquear la clave maestra.',
      );
    } finally {
      setBusy(false);
    }
  }

  function openRestoreModal() {
    setRestoreFile(null);
    setRestorePassphrase('');
    setRestoreError(null);
    setPreBackupFeedback(null);
    setRestoreOpen(true);
  }

  async function handlePreRestoreBackup() {
    setRestoreError(null);
    setPreBackupFeedback(null);
    setPreBackupBusy(true);
    try {
      await onDownloadBackup();
      setPreBackupFeedback(
        'Copia del hogar actual descargada (.huchbackup). Ahora puedes continuar o cancelar.',
      );
    } catch (err) {
      setRestoreError(
        err instanceof Error
          ? err.message
          : 'No se pudo descargar la copia del hogar actual.',
      );
    } finally {
      setPreBackupBusy(false);
    }
  }

  async function handleRestoreSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRestoreError(null);

    if (!restoreFile) {
      setRestoreError('Selecciona un archivo de copia de seguridad (.huchbackup).');
      return;
    }
    if (!restorePassphrase) {
      setRestoreError('Introduce la clave maestra de la copia de seguridad.');
      return;
    }

    setRestoreBusy(true);
    try {
      await onRestoreBackup(restoreFile, restorePassphrase);
      setRestoreOpen(false);
    } catch (err) {
      setRestoreError(
        err instanceof Error
          ? err.message
          : 'No se pudo restaurar la copia de seguridad.',
      );
    } finally {
      setRestoreBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="text-base font-semibold text-slate-900">
          Copias de seguridad locales
        </h2>
        <p className="text-xs text-slate-500">
          Exporta o restaura en cualquier momento un fichero cifrado{' '}
          <code>.huchbackup</code> con todas las cuentas, movimientos, presupuestos,
          planificaciones y tickets locales del hogar.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
        >
          {error}
        </div>
      )}
      {feedback && (
        <p className="mt-3 text-sm font-medium text-emerald-700">{feedback}</p>
      )}

      {needsUnlock && (
        <form
          onSubmit={handleUnlockSubmit}
          className="mt-4 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5"
        >
          <label
            htmlFor="backup-unlock-master-key"
            className="block text-xs font-medium text-amber-950"
          >
            Clave maestra del hogar (necesaria para cifrar la copia)
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="backup-unlock-master-key"
              type="password"
              value={unlockPassphrase}
              onChange={(e) => setUnlockPassphrase(e.target.value)}
              placeholder="Introduce la clave maestra"
              className="flex-1 rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy || !unlockPassphrase}
              className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              Desbloquear y descargar
            </button>
          </div>
        </form>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={handleExportClick}
          className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60 sm:text-sm"
        >
          {busy ? 'Generando copia...' : 'Descargar copia de seguridad'}
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={openRestoreModal}
          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 sm:text-sm"
        >
          Restaurar copia de seguridad
        </button>
      </div>

      <Modal
        isOpen={restoreOpen}
        title="Restaurar copia de seguridad"
        onClose={() => setRestoreOpen(false)}
        disableClose={restoreBusy || preBackupBusy}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleRestoreSubmit} className="space-y-4" noValidate>
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900">
            <p className="font-semibold">
              Esta acción reemplazará por completo los datos locales de{' '}
              <strong>{householdName}</strong>.
            </p>
            <p className="mt-1">
              También se desconectará cualquier sesión de Google Drive vinculada en
              este dispositivo para evitar mezclar hogares. Si quieres conservar el
              estado actual, descarga antes una copia.
            </p>
            <button
              type="button"
              disabled={preBackupBusy || restoreBusy}
              onClick={handlePreRestoreBackup}
              className="mt-2.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
            >
              {preBackupBusy
                ? 'Descargando copia...'
                : 'Descargar copia del hogar actual'}
            </button>
          </div>

          {preBackupFeedback && (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              {preBackupFeedback}
            </p>
          )}

          {restoreError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
            >
              {restoreError}
            </div>
          )}

          <div>
            <label
              htmlFor="restore-backup-file"
              className="block text-sm font-medium text-slate-700"
            >
              Archivo de copia de seguridad (.huchbackup)
            </label>
            <input
              id="restore-backup-file"
              type="file"
              accept=".huchbackup,application/json"
              onChange={(e) => setRestoreFile(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-teal-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-teal-800 hover:file:bg-teal-100"
            />
          </div>

          <div>
            <label
              htmlFor="restore-backup-passphrase"
              className="block text-sm font-medium text-slate-700"
            >
              Clave maestra de la copia
            </label>
            <input
              id="restore-backup-passphrase"
              type="password"
              value={restorePassphrase}
              onChange={(e) => setRestorePassphrase(e.target.value)}
              placeholder="Introduce la clave maestra de la copia"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={restoreBusy || preBackupBusy}
              onClick={() => setRestoreOpen(false)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={restoreBusy || preBackupBusy}
              className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
            >
              {restoreBusy ? 'Restaurando...' : 'Reemplazar hogar y restaurar'}
            </button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
