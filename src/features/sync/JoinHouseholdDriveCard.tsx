import { useState, type FormEvent } from 'react';
import type { DriveConnectionState } from './cloudSyncController';

export interface JoinHouseholdDriveCardProps {
  state: DriveConnectionState;
  onStartConnect: () => Promise<void>;
  onJoinHousehold: (folderIdOrUrl: string, masterPassphrase: string) => Promise<void>;
}

export function JoinHouseholdDriveCard({
  state,
  onStartConnect,
  onJoinHousehold,
}: JoinHouseholdDriveCardProps) {
  const [folderInput, setFolderInput] = useState(state.folderId ?? '');
  const [masterPassphrase, setMasterPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConnect() {
    setError(null);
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!folderInput.trim()) {
      setError('Introduce el enlace o identificador de la carpeta compartida del hogar.');
      return;
    }
    if (!masterPassphrase) {
      setError('Introduce la clave maestra del hogar.');
      return;
    }

    setBusy(true);
    try {
      await onJoinHousehold(folderInput.trim(), masterPassphrase);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo descargar e hidratar el hogar desde Google Drive.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900">
        Unirme a un hogar existente (Google Drive)
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Conecta tu cuenta de Google, indica la carpeta compartida del hogar y verifica
        la clave maestra para descargar los datos cifrados a este dispositivo.
      </p>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {state.status === 'disconnected' ? (
        <div className="mt-5 space-y-3">
          {!state.isOAuthConfigured && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Falta configurar <code>VITE_GOOGLE_CLIENT_ID</code> para conectar Google
              Drive en este entorno.
            </p>
          )}
          <button
            type="button"
            disabled={busy || !state.isOAuthConfigured}
            onClick={handleConnect}
            className="w-full rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            Conectar Google Drive
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            Cuenta de Google Drive conectada. Indica ahora la carpeta compartida y la
            clave maestra del hogar.
          </p>

          <div>
            <label
              htmlFor="join-drive-folder"
              className="block text-sm font-medium text-slate-700"
            >
              Enlace o ID de carpeta compartida
            </label>
            <input
              id="join-drive-folder"
              type="text"
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="join-master-key"
              className="block text-sm font-medium text-slate-700"
            >
              Clave maestra del hogar
            </label>
            <input
              id="join-master-key"
              type="password"
              value={masterPassphrase}
              onChange={(e) => setMasterPassphrase(e.target.value)}
              placeholder="Introduce la clave maestra"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60 sm:w-auto"
          >
            {busy ? 'Descargando hogar...' : 'Descargar y unir dispositivo'}
          </button>
        </form>
      )}
    </section>
  );
}
