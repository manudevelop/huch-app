import { useState, type FormEvent } from 'react';
import { isValidPinFormat } from '../../infrastructure/crypto/pinHash';
import {
  SUPPORTED_CURRENCIES,
  type SetupHouseholdInput,
} from './householdService';

export interface HouseholdSetupFormProps {
  onSubmit: (input: SetupHouseholdInput) => Promise<void>;
}

export function HouseholdSetupForm({ onSubmit }: HouseholdSetupFormProps) {
  const [householdName, setHouseholdName] = useState('');
  const [currency, setCurrency] = useState<string>('EUR');
  const [masterPassphrase, setMasterPassphrase] = useState('');
  const [masterPassphraseConfirm, setMasterPassphraseConfirm] = useState('');
  const [firstMemberName, setFirstMemberName] = useState('');
  const [firstMemberPin, setFirstMemberPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!householdName.trim()) {
      setError('El nombre del hogar es obligatorio.');
      return;
    }
    if (masterPassphrase.length < 8) {
      setError('La clave maestra debe tener al menos 8 caracteres.');
      return;
    }
    if (masterPassphrase !== masterPassphraseConfirm) {
      setError('Las claves maestras no coinciden.');
      return;
    }
    if (!firstMemberName.trim()) {
      setError('El nombre del primer miembro es obligatorio.');
      return;
    }
    if (!isValidPinFormat(firstMemberPin)) {
      setError('El PIN debe tener entre 4 y 6 dígitos numéricos.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        householdName: householdName.trim(),
        currency,
        masterPassphrase,
        masterPassphraseConfirm,
        firstMemberName: firstMemberName.trim(),
        firstMemberPin,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el hogar.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Configura tu hogar</h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        Define los datos del hogar, la clave maestra de cifrado y tu perfil inicial
        con PIN para empezar a operar offline.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
          >
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label
              htmlFor="setup-household-name"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Nombre del hogar
            </label>
            <input
              id="setup-household-name"
              type="text"
              value={householdName}
              onChange={(e) => setHouseholdName(e.target.value)}
              placeholder="Ej. Casa Ruiz"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-400"
            />
          </div>

          <div>
            <label
              htmlFor="setup-currency"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Moneda
            </label>
            <select
              id="setup-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-teal-400"
            >
              {SUPPORTED_CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="setup-master-key"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Clave maestra del hogar
            </label>
            <input
              id="setup-master-key"
              type="password"
              autoComplete="new-password"
              value={masterPassphrase}
              onChange={(e) => setMasterPassphrase(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-400"
            />
          </div>

          <div>
            <label
              htmlFor="setup-master-key-confirm"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Confirmar clave maestra
            </label>
            <input
              id="setup-master-key-confirm"
              type="password"
              autoComplete="new-password"
              value={masterPassphraseConfirm}
              onChange={(e) => setMasterPassphraseConfirm(e.target.value)}
              placeholder="Repite la clave maestra"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-400"
            />
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Primer miembro</h3>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="setup-member-name"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Tu nombre
              </label>
              <input
                id="setup-member-name"
                type="text"
                value={firstMemberName}
                onChange={(e) => setFirstMemberName(e.target.value)}
                placeholder="Ej. Ana"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-400"
              />
            </div>

            <div>
              <label
                htmlFor="setup-member-pin"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Tu PIN (4–6 dígitos)
              </label>
              <input
                id="setup-member-pin"
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoComplete="new-password"
                value={firstMemberPin}
                onChange={(e) => setFirstMemberPin(e.target.value)}
                placeholder="Ej. 1234"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm tracking-widest text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-teal-400"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500 sm:w-auto"
        >
          {submitting ? 'Creando hogar...' : 'Crear hogar'}
        </button>
      </form>
    </section>
  );
}
