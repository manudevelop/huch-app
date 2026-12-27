import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Category } from './categoryRepository';
import { CategoriesPanel } from './CategoriesPanel';

const categories: Category[] = [
  {
    id: 'cat-casa',
    householdId: 'hh-1',
    parentId: null,
    name: 'Casa',
    kind: 'expense',
    isArchived: false,
    revision: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'cat-luz',
    householdId: 'hh-1',
    parentId: 'cat-casa',
    name: 'Electricidad',
    kind: 'expense',
    isArchived: false,
    revision: 1,
    createdAt: '2026-01-01T00:00:01Z',
    updatedAt: '2026-01-01T00:00:01Z',
  },
  {
    id: 'cat-ingresos',
    householdId: 'hh-1',
    parentId: null,
    name: 'Ingresos',
    kind: 'income',
    isArchived: false,
    revision: 1,
    createdAt: '2026-01-01T00:00:02Z',
    updatedAt: '2026-01-01T00:00:02Z',
  },
  {
    id: 'cat-old',
    householdId: 'hh-1',
    parentId: 'cat-casa',
    name: 'Teléfono fijo',
    kind: 'expense',
    isArchived: true,
    revision: 2,
    createdAt: '2026-01-01T00:00:03Z',
    updatedAt: '2026-01-01T00:00:03Z',
  },
];

describe('CategoriesPanel', () => {
  it('oculta el alta principal inicialmente, crea categoría padre en modal y mantiene subcategoría/renombrado/archivado inline', async () => {
    const user = userEvent.setup();
    const onCreateCategory = vi.fn().mockResolvedValue(undefined);
    const onRenameCategory = vi.fn().mockResolvedValue(undefined);
    const onArchiveCategory = vi.fn().mockResolvedValue(undefined);
    const onRestoreCategory = vi.fn().mockResolvedValue(undefined);

    render(
      <CategoriesPanel
        categories={categories}
        onCreateCategory={onCreateCategory}
        onRenameCategory={onRenameCategory}
        onArchiveCategory={onArchiveCategory}
        onRestoreCategory={onRestoreCategory}
      />,
    );

    // Formulario de nueva categoría principal oculto inicialmente
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/nueva categoría principal/i)).not.toBeInTheDocument();

    expect(screen.getByText('Casa')).toBeInTheDocument();
    expect(screen.getByText('Electricidad')).toBeInTheDocument();
    expect(screen.getByText('Ingresos')).toBeInTheDocument();
    expect(screen.queryByText('Teléfono fijo')).not.toBeInTheDocument();

    // Abrir modal con botón contextual y probar error de validación dentro de la modal
    await user.click(screen.getByRole('button', { name: /\+ nueva categoría/i }));
    const dialog = screen.getByRole('dialog', { name: 'Nueva categoría principal' });
    expect(
      screen.queryByRole('button', { name: /acceso rápido: nueva categoría/i }),
    ).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /añadir categoría/i }));
    expect(within(dialog).getByRole('alert')).toBeInTheDocument();
    expect(onCreateCategory).not.toHaveBeenCalled();

    // Crear nueva categoría padre -> cierra modal y muestra feedback
    await user.type(within(dialog).getByLabelText(/nueva categoría principal/i), 'Mascotas');
    await user.selectOptions(within(dialog).getByLabelText(/tipo de categoría/i), 'expense');
    await user.click(within(dialog).getByRole('button', { name: /añadir categoría/i }));
    expect(onCreateCategory).toHaveBeenCalledWith({
      name: 'Mascotas',
      kind: 'expense',
      parentId: null,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(/categoría creada/i)).toBeInTheDocument();

    // Reabrir con FAB móvil -> limpio y cerrar con Cancelar
    await user.click(
      screen.getByRole('button', { name: /acceso rápido: nueva categoría/i }),
    );
    const reopened = screen.getByRole('dialog', { name: 'Nueva categoría principal' });
    expect(within(reopened).getByLabelText(/nueva categoría principal/i)).toHaveValue('');
    await user.click(within(reopened).getByRole('button', { name: /cancelar/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Crear subcategoría bajo Casa (sigue inline)
    await user.click(screen.getByRole('button', { name: /añadir subcategoría a casa/i }));
    await user.type(screen.getByLabelText(/nueva subcategoría para casa/i), 'Telecomunicaciones');
    await user.click(screen.getByRole('button', { name: /guardar subcategoría/i }));
    expect(onCreateCategory).toHaveBeenCalledWith({
      name: 'Telecomunicaciones',
      parentId: 'cat-casa',
    });

    // Renombrar Electricidad
    await user.click(screen.getByRole('button', { name: /renombrar electricidad/i }));
    const renameInput = screen.getByLabelText(/nuevo nombre para electricidad/i);
    await user.clear(renameInput);
    await user.type(renameInput, 'Luz y gas');
    await user.click(screen.getByRole('button', { name: /guardar nombre/i }));
    expect(onRenameCategory).toHaveBeenCalledWith('cat-luz', 'Luz y gas');

    // Archivar Electricidad
    await user.click(screen.getByRole('button', { name: /archivar electricidad/i }));
    expect(onArchiveCategory).toHaveBeenCalledWith('cat-luz');

    // Mostrar archivadas y restaurar Teléfono fijo
    await user.click(screen.getByLabelText(/mostrar archivadas/i));
    expect(screen.getByText('Teléfono fijo')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /restaurar teléfono fijo/i }));
    expect(onRestoreCategory).toHaveBeenCalledWith('cat-old');
  });
});
