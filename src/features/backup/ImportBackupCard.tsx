import { useState, type FormEvent } from 'react';

export interface ImportBackupCardProps {
  onImportBackup: (file: File, masterPassphrase: string) => Promise<void>;
}

export function ImportBackupCard({ onImportBackup }: ImportBackupCardProps) {
  const [file, setFile] = useState<File | null>(null);
  const [masterPassphrase, setMasterPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!file) {
      setError('Selecciona un archivo de copia de seguridad (.huchbackup).');
      return;
    }
    if (!masterPassphrase) {
      setError('Introduce la clave maestra de la copia de seguridad.');
      return;
    }

    setBusy(true);
    try {
      await onImportBackup(file, masterPassphrase);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo importar la copia de seguridad.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900">
        Importar copia de seguridad
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Selecciona un archivo <code>.huchbackup</code> guardado previamente e
        introduce la clave maestra del hogar para restaurar tus datos y acceder con
        tu PIN.
      </p>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
        <div>
          <label
            htmlFor="onboarding-backup-file"
            className="block text-sm font-medium text-slate-700"
          >
            Archivo de copia de seguridad (.huchbackup)
          </label>
          <input
            id="onboarding-backup-file"
            type="file"
            accept=".huchbackup,application/json"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-teal-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-teal-800 hover:file:bg-teal-100"
          />
        </div>

        <div>
          <label
            htmlFor="onboarding-backup-passphrase"
            className="block text-sm font-medium text-slate-700"
          >
            Clave maestra de la copia
          </label>
          <input
            id="onboarding-backup-passphrase"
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
          {busy ? 'Restaurando hogar...' : 'Importar y restaurar'}
        </button>
      </form>
    </section>
  );
}
