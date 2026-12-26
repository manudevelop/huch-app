import { useEffect, useState, type FormEvent } from 'react';
import type { Household } from './householdRepository';

export interface HouseholdSettingsCardProps {
  household: Household;
  onRenameHousehold: (newName: string) => Promise<void>;
}

export function HouseholdSettingsCard({
  household,
  onRenameHousehold,
}: HouseholdSettingsCardProps) {
  const [name, setName] = useState(household.name);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(household.name);
  }, [household.name]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(false);

    if (!name.trim()) {
      setError('El nombre del hogar es obligatorio.');
      return;
    }

    setSaving(true);
    try {
      await onRenameHousehold(name.trim());
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el nombre.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">Hogar</h2>
        <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
          Moneda: {household.currency}
        </span>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
        noValidate
      >
        <div className="flex-1">
          <label
            htmlFor="household-settings-name"
            className="block text-sm font-medium text-slate-700"
          >
            Nombre del hogar
          </label>
          <input
            id="household-settings-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSaved(false);
            }}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
        >
          {saving ? 'Guardando...' : 'Guardar nombre'}
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-2 text-sm text-rose-700">
          {error}
        </p>
      )}
      {saved && (
        <p className="mt-2 text-sm text-emerald-700">Nombre del hogar actualizado.</p>
      )}
    </section>
  );
}
