import { useState, type FormEvent } from 'react';
import { isValidPinFormat } from '../../infrastructure/crypto/pinHash';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { MobileFab } from '../../shared/ui/MobileFab';
import { Modal } from '../../shared/ui/Modal';
import type { Member } from './memberRepository';

export interface MembersPanelProps {
  currentUser: Member;
  members: readonly Member[];
  onAddMember: (name: string, pin: string) => Promise<void>;
  onRenameMember: (memberId: string, newName: string) => Promise<void>;
  onChangeOwnPin: (currentPin: string, newPin: string) => Promise<void>;
  onResetMemberPin: (memberId: string, newPin: string) => Promise<void>;
  onDeactivateMember: (memberId: string) => Promise<void>;
}

type ActiveAction =
  | { kind: 'none' }
  | { kind: 'change-own-pin' }
  | { kind: 'rename'; memberId: string }
  | { kind: 'reset-pin'; memberId: string };

export function MembersPanel({
  currentUser,
  members,
  onAddMember,
  onRenameMember,
  onChangeOwnPin,
  onResetMemberPin,
  onDeactivateMember,
}: MembersPanelProps) {
  const [newName, setNewName] = useState('');
  const [newPin, setNewPin] = useState('');
  const [action, setAction] = useState<ActiveAction>({ kind: 'none' });

  const [currentPinInput, setCurrentPinInput] = useState('');
  const [nextPinInput, setNextPinInput] = useState('');
  const [renameInput, setRenameInput] = useState('');

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [pendingDeactivateMember, setPendingDeactivateMember] =
    useState<Member | null>(null);
  const [deactivateError, setDeactivateError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const canDeactivate = members.length > 1;

  function openCreateModal() {
    setCreateError(null);
    setFeedback(null);
    setIsCreateOpen(true);
  }

  function closeCreateModal() {
    setCreateError(null);
    setIsCreateOpen(false);
  }

  async function handleAddMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setFeedback(null);

    if (!newName.trim()) {
      setCreateError('El nombre del miembro es obligatorio.');
      return;
    }
    if (!isValidPinFormat(newPin)) {
      setCreateError('El PIN debe tener entre 4 y 6 dígitos numéricos.');
      return;
    }

    setBusy(true);
    try {
      await onAddMember(newName.trim(), newPin);
      setNewName('');
      setNewPin('');
      setCreateError(null);
      setIsCreateOpen(false);
      setFeedback('Miembro añadido correctamente.');
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'No se pudo añadir el miembro.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleChangeOwnPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    if (!isValidPinFormat(nextPinInput)) {
      setError('El nuevo PIN debe tener entre 4 y 6 dígitos numéricos.');
      return;
    }

    setBusy(true);
    try {
      await onChangeOwnPin(currentPinInput, nextPinInput);
      setCurrentPinInput('');
      setNextPinInput('');
      setAction({ kind: 'none' });
      setFeedback('Tu PIN ha sido actualizado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar tu PIN.');
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPin(
    event: FormEvent<HTMLFormElement>,
    memberId: string,
  ) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    if (!isValidPinFormat(nextPinInput)) {
      setError('El nuevo PIN debe tener entre 4 y 6 dígitos numéricos.');
      return;
    }

    setBusy(true);
    try {
      await onResetMemberPin(memberId, nextPinInput);
      setNextPinInput('');
      setAction({ kind: 'none' });
      setFeedback('PIN restablecido correctamente.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo restablecer el PIN.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRename(
    event: FormEvent<HTMLFormElement>,
    memberId: string,
  ) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    if (!renameInput.trim()) {
      setError('El nombre del miembro es obligatorio.');
      return;
    }

    setBusy(true);
    try {
      await onRenameMember(memberId, renameInput.trim());
      setRenameInput('');
      setAction({ kind: 'none' });
      setFeedback('Nombre actualizado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo renombrar el miembro.');
    } finally {
      setBusy(false);
    }
  }

  function requestDeactivate(member: Member) {
    setDeactivateError(null);
    setError(null);
    setFeedback(null);
    setPendingDeactivateMember(member);
  }

  function cancelDeactivate() {
    setDeactivateError(null);
    setPendingDeactivateMember(null);
  }

  async function confirmDeactivate() {
    if (!pendingDeactivateMember) {
      return;
    }
    const targetId = pendingDeactivateMember.id;
    setDeactivateError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onDeactivateMember(targetId);
      setPendingDeactivateMember(null);
      setFeedback('Miembro desactivado.');
    } catch (err) {
      setDeactivateError(
        err instanceof Error ? err.message : 'No se pudo desactivar el miembro.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Miembros del hogar
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setAction(
                action.kind === 'change-own-pin'
                  ? { kind: 'none' }
                  : { kind: 'change-own-pin' },
              );
              setCurrentPinInput('');
              setNextPinInput('');
              setError(null);
            }}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cambiar mi PIN
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 sm:text-sm"
          >
            + Añadir conviviente
          </button>
        </div>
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
        <p className="mt-3 text-sm text-emerald-700 dark:text-emerald-400">{feedback}</p>
      )}

      {action.kind === 'change-own-pin' && (
        <form
          onSubmit={handleChangeOwnPin}
          className="mt-4 space-y-3 rounded-xl border border-teal-200 bg-teal-50/50 p-4 dark:border-teal-900 dark:bg-teal-950/30"
          noValidate
        >
          <h3 className="text-sm font-semibold text-teal-900 dark:text-teal-200">
            Cambiar mi PIN ({currentUser.name})
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="own-pin-current"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                PIN actual
              </label>
              <input
                id="own-pin-current"
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={currentPinInput}
                onChange={(e) => setCurrentPinInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label
                htmlFor="own-pin-new"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Nuevo PIN (4–6 dígitos)
              </label>
              <input
                id="own-pin-new"
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={nextPinInput}
                onChange={(e) => setNextPinInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            Actualizar PIN
          </button>
        </form>
      )}

      <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
        {members.map((member) => {
          const isCurrent = member.id === currentUser.id;
          const isRenaming =
            action.kind === 'rename' && action.memberId === member.id;
          const isResetting =
            action.kind === 'reset-pin' && action.memberId === member.id;

          return (
            <li key={member.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-900 dark:text-slate-100">{member.name}</span>
                  {isCurrent && (
                    <span className="rounded-full bg-teal-100 px-2 py-0.5 text-xs font-medium text-teal-800 dark:bg-teal-950/70 dark:text-teal-200">
                      Tú
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-label={`Renombrar a ${member.name}`}
                    onClick={() => {
                      setAction({ kind: 'rename', memberId: member.id });
                      setRenameInput(member.name);
                      setError(null);
                    }}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Renombrar
                  </button>

                  {!isCurrent && (
                    <button
                      type="button"
                      aria-label={`Restablecer PIN de ${member.name}`}
                      onClick={() => {
                        setAction({ kind: 'reset-pin', memberId: member.id });
                        setNextPinInput('');
                        setError(null);
                      }}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Restablecer PIN
                    </button>
                  )}

                  <button
                    type="button"
                    aria-label={`Desactivar a ${member.name}`}
                    disabled={!canDeactivate || busy}
                    onClick={() => requestDeactivate(member)}
                    className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/50"
                  >
                    Desactivar
                  </button>
                </div>
              </div>

              {isRenaming && (
                <form
                  onSubmit={(e) => handleRename(e, member.id)}
                  className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
                  noValidate
                >
                  <div className="flex-1">
                    <label
                      htmlFor={`rename-${member.id}`}
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Nuevo nombre para {member.name}
                    </label>
                    <input
                      id={`rename-${member.id}`}
                      type="text"
                      value={renameInput}
                      onChange={(e) => setRenameInput(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    Confirmar nombre
                  </button>
                </form>
              )}

              {isResetting && (
                <form
                  onSubmit={(e) => handleResetPin(e, member.id)}
                  className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
                  noValidate
                >
                  <div className="flex-1">
                    <label
                      htmlFor={`reset-pin-${member.id}`}
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Nuevo PIN para {member.name}
                    </label>
                    <input
                      id={`reset-pin-${member.id}`}
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={nextPinInput}
                      onChange={(e) => setNextPinInput(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    Guardar nuevo PIN
                  </button>
                </form>
              )}
            </li>
          );
        })}
      </ul>

      <Modal
        isOpen={isCreateOpen}
        title="Añadir conviviente"
        onClose={closeCreateModal}
        disableClose={busy}
      >
        {createError && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
          >
            {createError}
          </div>
        )}

        <form onSubmit={handleAddMember} className="grid gap-3 sm:grid-cols-2" noValidate>
          <div>
            <label
              htmlFor="add-member-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Nombre del nuevo miembro
            </label>
            <input
              id="add-member-name"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ej. Luis"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>
          <div>
            <label
              htmlFor="add-member-pin"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              PIN inicial (4–6 dígitos)
            </label>
            <input
              id="add-member-pin"
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="1234"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tracking-widest text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800 sm:col-span-2">
            <button
              type="button"
              disabled={busy}
              onClick={closeCreateModal}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              Añadir miembro
            </button>
          </div>
        </form>
      </Modal>

      {!isCreateOpen && (
        <MobileFab
          label="Acceso rápido: Añadir conviviente"
          onClick={openCreateModal}
        />
      )}
      <ConfirmDialog
        isOpen={pendingDeactivateMember !== null}
        title="Desactivar conviviente"
        description={
          pendingDeactivateMember
            ? `Vas a desactivar a "${pendingDeactivateMember.name}". Dejará de poder iniciar sesión en el hogar con su PIN.`
            : ''
        }
        warning={
          pendingDeactivateMember?.id === currentUser.id
            ? 'Estás desactivando tu propio perfil: al confirmar se cerrará tu sesión inmediatamente.'
            : undefined
        }
        confirmLabel="Desactivar conviviente"
        busy={busy}
        error={deactivateError}
        onConfirm={confirmDeactivate}
        onCancel={cancelDeactivate}
      />
    </section>
  );
}
