import { useState, type FormEvent } from 'react';
import type { DriveConnectionState } from './cloudSyncController';
import type { SyncRunSummary } from './syncTypes';

export interface DriveSyncCardProps {
  householdName: string;
  state: DriveConnectionState;
  openConflictsCount: number;
  onStartConnect: () => Promise<void>;
  onCreateFolder: (folderName: string) => Promise<void>;
  onLinkFolder: (folderIdOrUrl: string) => void;
  onSyncNow: () => Promise<SyncRunSummary>;
  onToggleAutoSync: (enabled: boolean) => void;
  onDisconnect: () => void;
  onOpenConflicts?: () => void;
}

function formatSyncTimestamp(iso: string | null): string {
  if (!iso) return 'Todavía no sincronizado';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(parsed);
}

export function DriveSyncCard({
  householdName,
  state,
  openConflictsCount,
  onStartConnect,
  onCreateFolder,
  onLinkFolder,
  onSyncNow,
  onToggleAutoSync,
  onDisconnect,
  onOpenConflicts,
}: DriveSyncCardProps) {
  const [folderInput, setFolderInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleConnect() {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onStartConnect();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar la conexión con Google Drive.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateFolder() {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onCreateFolder(`HuchApp - ${householdName}`);
      setFeedback(
        'Carpeta creada en Google Drive. Compártela con los demás miembros del hogar.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo crear la carpeta en Google Drive.',
      );
    } finally {
      setBusy(false);
    }
  }

  function handleLinkFolderSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      onLinkFolder(folderInput);
      setFolderInput('');
      setFeedback('Carpeta compartida vinculada correctamente.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo vincular la carpeta de Google Drive.',
      );
    }
  }

  async function handleSyncClick() {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      const summary = await onSyncNow();
      setFeedback(
        `Sincronización completada (${summary.pulledDeltas} deltas recibidos, ${summary.pushedOps} cambios enviados${
          summary.uploadedReceipts > 0
            ? `, ${summary.uploadedReceipts} tickets subidos`
            : ''
        }).`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo completar la sincronización con Google Drive.',
      );
    } finally {
      setBusy(false);
    }
  }

  const statusBadge =
    state.status === 'connected'
      ? {
          label: 'Conectado',
          cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200',
        }
      : state.status === 'oauth_connected_no_folder'
        ? {
            label: 'Falta carpeta',
            cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200',
          }
        : {
            label: 'Sin conectar',
            cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
          };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Sincronización cifrada (Google Drive)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Todos los deltas, snapshots y tickets se cifran en tu dispositivo con la
            clave maestra del hogar antes de subirlos a Drive.
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadge.cls}`}
        >
          {statusBadge.label}
        </span>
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

      {state.status === 'disconnected' && (
        <div className="mt-4 space-y-3">
          {!state.isOAuthConfigured && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              Para activar Google Drive en este despliegue, configura{' '}
              <code>VITE_GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_ID</code> y{' '}
              <code>GOOGLE_CLIENT_SECRET</code> en Cloudflare Pages (consulta el README).
            </p>
          )}
          <button
            type="button"
            disabled={busy || !state.isOAuthConfigured}
            onClick={handleConnect}
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            Conectar Google Drive
          </button>
        </div>
      )}

      {state.status === 'oauth_connected_no_folder' && (
        <div className="mt-4 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/60">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Opción 1: Crea una nueva carpeta del hogar en tu Drive y compártela con
              tus convivientes.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={handleCreateFolder}
              className="mt-2.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              Crear carpeta del hogar
            </button>
          </div>

          <form
            onSubmit={handleLinkFolderSubmit}
            className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/60"
            noValidate
          >
            <label
              htmlFor="drive-link-folder"
              className="block text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              Opción 2: Enlace o ID de carpeta compartida existente
            </label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                id="drive-link-folder"
                type="text"
                value={folderInput}
                onChange={(e) => setFolderInput(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/..."
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl border border-teal-700 bg-white px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-60 dark:border-teal-500 dark:bg-slate-900 dark:text-teal-300 dark:hover:bg-teal-950/50"
              >
                Vincular carpeta
              </button>
            </div>
          </form>

          <button
            type="button"
            disabled={busy}
            onClick={onDisconnect}
            className="text-xs font-medium text-rose-700 hover:underline dark:text-rose-400"
          >
            Desconectar Google Drive
          </button>
        </div>
      )}

      {state.status === 'connected' && (
        <div className="mt-4 space-y-4">
          <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
            <p>
              <span className="font-semibold">Carpeta compartida:</span>{' '}
              {state.folderName ? `${state.folderName} · ` : ''}
              <code className="rounded bg-white px-1.5 py-0.5 text-[11px] dark:bg-slate-900 dark:text-slate-200">
                {state.folderId}
              </code>
            </p>
            <p>
              <span className="font-semibold">Última sincronización:</span>{' '}
              {formatSyncTimestamp(state.lastSyncedAt)}
            </p>
            {state.folderId && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Comparte esta carpeta en Google Drive con tus convivientes y pásales el
                ID o enlace junto con la clave maestra del hogar.
              </p>
            )}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={state.autoSyncOnOnline}
              onChange={(e) => onToggleAutoSync(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600 dark:border-slate-600"
            />
            Sincronizar automáticamente al recuperar conexión
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleSyncClick}
              className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500 sm:text-sm"
            >
              {busy ? 'Sincronizando...' : 'Sincronizar ahora'}
            </button>

            {openConflictsCount > 0 && onOpenConflicts && (
              <button
                type="button"
                onClick={onOpenConflicts}
                className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-950"
              >
                Revisar conflictos ({openConflictsCount})
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={onDisconnect}
              className="rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/50"
            >
              Desconectar Google Drive
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
