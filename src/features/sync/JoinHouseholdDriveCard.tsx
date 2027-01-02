import { useState, type FormEvent } from 'react';
import { getLegalLinks } from '../../shared/legal/legalLinks';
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
  const legalLinks = getLegalLinks();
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
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
        Unirme a un hogar existente (Google Drive)
      </h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        Conecta la misma cuenta de Google Drive del hogar, indica la carpeta del hogar
        creada por HuchApp y verifica la clave maestra para descargar los datos cifrados
        a este dispositivo.
      </p>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {state.status === 'disconnected' ? (
        <div className="mt-5 space-y-3">
          {!state.isOAuthConfigured && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              Falta configurar <code>VITE_GOOGLE_CLIENT_ID</code> para conectar Google
              Drive en este entorno.
            </p>
          )}
          <button
            type="button"
            disabled={busy || !state.isOAuthConfigured}
            onClick={handleConnect}
            className="w-full rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 sm:w-auto"
          >
            Conectar Google Drive
          </button>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Consulta cómo protegemos tus datos cifrados en nuestra{' '}
            <a
              href={legalLinks.privacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-teal-700 underline underline-offset-2 hover:text-teal-800 dark:text-teal-400 dark:hover:text-teal-300"
            >
              Política de privacidad
            </a>{' '}
            y las{' '}
            <a
              href={legalLinks.termsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-teal-700 underline underline-offset-2 hover:text-teal-800 dark:text-teal-400 dark:hover:text-teal-300"
            >
              Condiciones del servicio
            </a>
            .
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
            Cuenta de Google Drive conectada. Indica ahora la carpeta compartida y la
            clave maestra del hogar.
          </p>

          <div>
            <label
              htmlFor="join-drive-folder"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Enlace o ID de carpeta compartida
            </label>
            <input
              id="join-drive-folder"
              type="text"
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor="join-master-key"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Clave maestra del hogar
            </label>
            <input
              id="join-master-key"
              type="password"
              value={masterPassphrase}
              onChange={(e) => setMasterPassphrase(e.target.value)}
              placeholder="Introduce la clave maestra"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500 sm:w-auto"
          >
            {busy ? 'Descargando hogar...' : 'Descargar y unir dispositivo'}
          </button>
        </form>
      )}
    </section>
  );
}
