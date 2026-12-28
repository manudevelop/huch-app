import { useMemo, useState, type FormEvent } from 'react';
import { isValidPinFormat } from '../../infrastructure/crypto/pinHash';
import type { Member } from './memberRepository';

export interface PinLoginViewProps {
  householdName: string;
  members: readonly Member[];
  onAuthenticate: (memberId: string, pin: string) => Promise<boolean>;
}

export function PinLoginView({
  householdName,
  members,
  onAuthenticate,
}: PinLoginViewProps) {
  const activeMembers = useMemo(
    () => members.filter((member) => member.isActive),
    [members],
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    activeMembers.length === 1 ? activeMembers[0].id : null,
  );
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const selectedMember = activeMembers.find((m) => m.id === selectedId) ?? null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedMember) {
      setError('Selecciona un perfil antes de introducir el PIN.');
      return;
    }
    if (!isValidPinFormat(pin)) {
      setError('El PIN debe tener entre 4 y 6 dígitos numéricos.');
      return;
    }

    setError(null);
    setVerifying(true);
    try {
      const ok = await onAuthenticate(selectedMember.id, pin);
      if (!ok) {
        setError('PIN incorrecto. Inténtalo de nuevo.');
        setPin('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al comprobar el PIN.');
    } finally {
      setVerifying(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center gap-3.5">
        <img
          src={`${import.meta.env.BASE_URL}icons/icon-192.png`}
          alt=""
          aria-hidden="true"
          width={48}
          height={48}
          className="h-12 w-12 shrink-0 rounded-xl object-cover shadow-xs ring-1 ring-black/5"
        />
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900">
            ¿Quién entra en {householdName}?
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Elige tu perfil e introduce tu PIN para desbloquear tu sesión.
          </p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {activeMembers.map((member) => {
          const isSelected = member.id === selectedId;
          return (
            <button
              key={member.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => {
                setSelectedId(member.id);
                setPin('');
                setError(null);
              }}
              className={
                isSelected
                  ? 'flex flex-col items-center gap-2 rounded-xl border-2 border-teal-600 bg-teal-50 p-4 text-center font-semibold text-teal-900'
                  : 'flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center font-medium text-slate-800 hover:border-teal-400 hover:bg-white'
              }
            >
              <span
                aria-hidden="true"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-teal-700 text-sm font-bold text-white"
              >
                {member.name.slice(0, 2).toUpperCase()}
              </span>
              <span className="w-full truncate text-sm">{member.name}</span>
            </button>
          );
        })}
      </div>

      {selectedMember && (
        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="login-pin-input"
              className="block text-sm font-medium text-slate-700"
            >
              PIN de {selectedMember.name}
            </label>
            <input
              id="login-pin-input"
              type="password"
              inputMode="numeric"
              maxLength={6}
              autoComplete="current-password"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="4–6 dígitos"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base tracking-widest focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          <button
            type="submit"
            disabled={verifying}
            className="w-full rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60 sm:w-auto"
          >
            {verifying ? 'Verificando...' : 'Entrar'}
          </button>
        </form>
      )}
    </section>
  );
}
