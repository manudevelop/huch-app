import { useMemo, useState, type FormEvent } from 'react';
import { MobileFab } from '../../shared/ui/MobileFab';
import { Modal } from '../../shared/ui/Modal';
import type { Category, CategoryKind } from './categoryRepository';
import { buildCategoryTree, type CategoryTreeNode } from './categoryService';

export interface CreateCategoryFormPayload {
  name: string;
  kind?: CategoryKind;
  parentId: string | null;
}

export interface CategoriesPanelProps {
  categories: readonly Category[];
  onCreateCategory: (payload: CreateCategoryFormPayload) => Promise<void>;
  onRenameCategory: (categoryId: string, newName: string) => Promise<void>;
  onArchiveCategory: (categoryId: string) => Promise<void>;
  onRestoreCategory: (categoryId: string) => Promise<void>;
}

type CategoryAction =
  | { kind: 'none' }
  | { kind: 'add-child'; parentId: string }
  | { kind: 'rename'; categoryId: string };

export function CategoriesPanel({
  categories,
  onCreateCategory,
  onRenameCategory,
  onArchiveCategory,
  onRestoreCategory,
}: CategoriesPanelProps) {
  const [newParentName, setNewParentName] = useState('');
  const [newParentKind, setNewParentKind] = useState<CategoryKind>('expense');
  const [showArchived, setShowArchived] = useState(false);

  const [action, setAction] = useState<CategoryAction>({ kind: 'none' });
  const [childName, setChildName] = useState('');
  const [renameInput, setRenameInput] = useState('');

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function openCreateModal() {
    setCreateError(null);
    setFeedback(null);
    setIsCreateOpen(true);
  }

  function closeCreateModal() {
    setCreateError(null);
    setIsCreateOpen(false);
  }

  const visibleCategories = useMemo(
    () => (showArchived ? categories : categories.filter((c) => !c.isArchived)),
    [categories, showArchived],
  );

  const tree = useMemo(() => buildCategoryTree(visibleCategories), [visibleCategories]);
  const expenseTree = useMemo(() => tree.filter((n) => n.kind === 'expense'), [tree]);
  const incomeTree = useMemo(() => tree.filter((n) => n.kind === 'income'), [tree]);

  async function handleCreateParent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setFeedback(null);

    if (!newParentName.trim()) {
      setCreateError('El nombre de la categoría es obligatorio.');
      return;
    }

    setBusy(true);
    try {
      await onCreateCategory({
        name: newParentName.trim(),
        kind: newParentKind,
        parentId: null,
      });
      setNewParentName('');
      setCreateError(null);
      setIsCreateOpen(false);
      setFeedback('Categoría creada.');
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'No se pudo crear la categoría.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateChild(
    event: FormEvent<HTMLFormElement>,
    parentId: string,
  ) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    if (!childName.trim()) {
      setError('El nombre de la subcategoría es obligatorio.');
      return;
    }

    setBusy(true);
    try {
      await onCreateCategory({
        name: childName.trim(),
        parentId,
      });
      setChildName('');
      setAction({ kind: 'none' });
      setFeedback('Subcategoría creada.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo crear la subcategoría.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRename(
    event: FormEvent<HTMLFormElement>,
    categoryId: string,
  ) {
    event.preventDefault();
    setError(null);
    setFeedback(null);

    if (!renameInput.trim()) {
      setError('El nombre de la categoría es obligatorio.');
      return;
    }

    setBusy(true);
    try {
      await onRenameCategory(categoryId, renameInput.trim());
      setRenameInput('');
      setAction({ kind: 'none' });
      setFeedback('Categoría renombrada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo renombrar.');
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive(categoryId: string) {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onArchiveCategory(categoryId);
      setAction({ kind: 'none' });
      setFeedback('Categoría archivada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo archivar.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore(categoryId: string) {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await onRestoreCategory(categoryId);
      setFeedback('Categoría restaurada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo restaurar.');
    } finally {
      setBusy(false);
    }
  }

  function renderTreeSection(title: string, nodes: readonly CategoryTreeNode[]) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
        {nodes.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">Sin categorías en este grupo.</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {nodes.map((parent) => {
              const isAddingChild =
                action.kind === 'add-child' && action.parentId === parent.id;
              const isRenamingParent =
                action.kind === 'rename' && action.categoryId === parent.id;

              return (
                <li
                  key={parent.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          parent.isArchived
                            ? 'font-semibold text-slate-400 line-through dark:text-slate-500'
                            : 'font-semibold text-slate-900 dark:text-slate-100'
                        }
                      >
                        {parent.name}
                      </span>
                      {parent.isArchived && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950/70 dark:text-amber-200">
                          Archivada
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {!parent.isArchived && (
                        <>
                          <button
                            type="button"
                            aria-label={`Añadir subcategoría a ${parent.name}`}
                            onClick={() => {
                              setAction({ kind: 'add-child', parentId: parent.id });
                              setChildName('');
                              setError(null);
                            }}
                            className="rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-50 dark:border-teal-800 dark:bg-slate-900 dark:text-teal-300 dark:hover:bg-teal-950/50"
                          >
                            + Subcategoría
                          </button>
                          <button
                            type="button"
                            aria-label={`Renombrar ${parent.name}`}
                            onClick={() => {
                              setAction({ kind: 'rename', categoryId: parent.id });
                              setRenameInput(parent.name);
                              setError(null);
                            }}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            Renombrar
                          </button>
                          <button
                            type="button"
                            aria-label={`Archivar ${parent.name}`}
                            disabled={busy}
                            onClick={() => handleArchive(parent.id)}
                            className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/50"
                          >
                            Archivar
                          </button>
                        </>
                      )}
                      {parent.isArchived && (
                        <button
                          type="button"
                          aria-label={`Restaurar ${parent.name}`}
                          disabled={busy}
                          onClick={() => handleRestore(parent.id)}
                          className="rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50 dark:border-teal-800 dark:bg-slate-900 dark:text-teal-300 dark:hover:bg-teal-950/50"
                        >
                          Restaurar
                        </button>
                      )}
                    </div>
                  </div>

                  {isRenamingParent && (
                    <form
                      onSubmit={(e) => handleRename(e, parent.id)}
                      className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
                      noValidate
                    >
                      <div className="flex-1">
                        <label
                          htmlFor={`rename-cat-${parent.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Nuevo nombre para {parent.name}
                        </label>
                        <input
                          id={`rename-cat-${parent.id}`}
                          type="text"
                          value={renameInput}
                          onChange={(e) => setRenameInput(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                      >
                        Guardar nombre
                      </button>
                    </form>
                  )}

                  {isAddingChild && (
                    <form
                      onSubmit={(e) => handleCreateChild(e, parent.id)}
                      className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
                      noValidate
                    >
                      <div className="flex-1">
                        <label
                          htmlFor={`add-child-${parent.id}`}
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Nueva subcategoría para {parent.name}
                        </label>
                        <input
                          id={`add-child-${parent.id}`}
                          type="text"
                          value={childName}
                          onChange={(e) => setChildName(e.target.value)}
                          placeholder="Ej. Telecomunicaciones"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                      >
                        Guardar subcategoría
                      </button>
                    </form>
                  )}

                  {parent.children.length > 0 && (
                    <ul className="mt-3 space-y-2 border-l-2 border-teal-200 pl-3 dark:border-teal-800">
                      {parent.children.map((child) => {
                        const isRenamingChild =
                          action.kind === 'rename' && action.categoryId === child.id;

                        return (
                          <li key={child.id} className="rounded-lg bg-white px-3 py-2 dark:bg-slate-900">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span
                                className={
                                  child.isArchived
                                    ? 'text-sm text-slate-400 line-through dark:text-slate-500'
                                    : 'text-sm text-slate-800 dark:text-slate-200'
                                }
                              >
                                {child.name}
                              </span>

                              <div className="flex flex-wrap gap-2">
                                {!child.isArchived && (
                                  <>
                                    <button
                                      type="button"
                                      aria-label={`Renombrar ${child.name}`}
                                      onClick={() => {
                                        setAction({ kind: 'rename', categoryId: child.id });
                                        setRenameInput(child.name);
                                        setError(null);
                                      }}
                                      className="rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                                    >
                                      Renombrar
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Archivar ${child.name}`}
                                      disabled={busy}
                                      onClick={() => handleArchive(child.id)}
                                      className="rounded-md border border-rose-200 px-2 py-0.5 text-xs text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/50"
                                    >
                                      Archivar
                                    </button>
                                  </>
                                )}
                                {child.isArchived && (
                                  <button
                                    type="button"
                                    aria-label={`Restaurar ${child.name}`}
                                    disabled={busy}
                                    onClick={() => handleRestore(child.id)}
                                    className="rounded-md border border-teal-200 px-2 py-0.5 text-xs text-teal-700 hover:bg-teal-50 dark:border-teal-800 dark:text-teal-300 dark:hover:bg-teal-950/50"
                                  >
                                    Restaurar
                                  </button>
                                )}
                              </div>
                            </div>

                            {isRenamingChild && (
                              <form
                                onSubmit={(e) => handleRename(e, child.id)}
                                className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end"
                                noValidate
                              >
                                <div className="flex-1">
                                  <label
                                    htmlFor={`rename-cat-${child.id}`}
                                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                                  >
                                    Nuevo nombre para {child.name}
                                  </label>
                                  <input
                                    id={`rename-cat-${child.id}`}
                                    type="text"
                                    value={renameInput}
                                    onChange={(e) => setRenameInput(e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                                  />
                                </div>
                                <button
                                  type="submit"
                                  disabled={busy}
                                  className="rounded-lg bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                                >
                                  Guardar nombre
                                </button>
                              </form>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Categorías compartidas (2 niveles)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Árbol común para todo el hogar. Cada categoría padre engloba a sus
              subcategorías.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600 dark:border-slate-600"
              />
              Mostrar archivadas
            </label>
            <button
              type="button"
              onClick={openCreateModal}
              className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 sm:text-sm"
            >
              + Nueva categoría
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
          <p className="mt-3 text-sm font-medium text-emerald-700 dark:text-emerald-400">{feedback}</p>
        )}
      </div>

      {renderTreeSection('Categorías de gastos', expenseTree)}
      {renderTreeSection('Categorías de ingresos', incomeTree)}

      <Modal
        isOpen={isCreateOpen}
        title="Nueva categoría principal"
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

        <form
          onSubmit={handleCreateParent}
          className="grid gap-3 sm:grid-cols-2"
          noValidate
        >
          <div>
            <label
              htmlFor="new-parent-category"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Nueva categoría principal
            </label>
            <input
              id="new-parent-category"
              type="text"
              value={newParentName}
              onChange={(e) => setNewParentName(e.target.value)}
              placeholder="Ej. Mascotas"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor="new-parent-kind"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Tipo de categoría
            </label>
            <select
              id="new-parent-kind"
              value={newParentKind}
              onChange={(e) => setNewParentKind(e.target.value as CategoryKind)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="expense">Gasto</option>
              <option value="income">Ingreso</option>
            </select>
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
              Añadir categoría
            </button>
          </div>
        </form>
      </Modal>

      {!isCreateOpen && (
        <MobileFab
          label="Acceso rápido: Nueva categoría"
          onClick={openCreateModal}
        />
      )}
    </section>
  );
}
