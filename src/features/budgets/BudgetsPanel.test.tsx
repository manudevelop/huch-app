import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Account } from '../accounts/accountRepository';
import type { Category } from '../categories/categoryRepository';
import type { BudgetProgress } from './budgetService';
import { BudgetsPanel } from './BudgetsPanel';

const accounts: Account[] = [
  {
    id: 'acc-shared',
    householdId: 'hh-1',
    name: 'Cuenta Casa',
    type: 'checking',
    visibility: 'shared',
    ownerUserId: null,
    initialBalanceCents: 100_000,
    isArchived: false,
    revision: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'acc-personal',
    householdId: 'hh-1',
    name: 'Mi Ahorro',
    type: 'savings',
    visibility: 'personal',
    ownerUserId: 'u-1',
    initialBalanceCents: 50_000,
    isArchived: false,
    revision: 1,
    createdAt: '2026-01-02T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
  },
];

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
    id: 'cat-nomina',
    householdId: 'hh-1',
    parentId: null,
    name: 'Ingresos',
    kind: 'income',
    isArchived: false,
    revision: 1,
    createdAt: '2026-01-01T00:00:02Z',
    updatedAt: '2026-01-01T00:00:02Z',
  },
];

const budgets: BudgetProgress[] = [
  {
    id: 'b-1',
    householdId: 'hh-1',
    name: 'Gastos Casa',
    limitCents: 100_000,
    periodType: 'monthly',
    startDate: '2027-02-01',
    endDate: null,
    periodStart: '2027-02-01',
    periodEnd: '2027-02-28',
    visibility: 'shared',
    ownerUserId: null,
    accountIds: ['acc-shared'],
    accountNames: ['Cuenta Casa'],
    categoryIds: ['cat-casa'],
    categoryNames: ['Casa'],
    spentCents: 85_000,
    remainingCents: 15_000,
    percentUsed: 85,
    status: 'warning',
    revision: 1,
  },
  {
    id: 'b-2',
    householdId: 'hh-1',
    name: 'Ocio Privado',
    limitCents: 20_000,
    periodType: 'monthly',
    startDate: '2027-02-01',
    endDate: null,
    periodStart: '2027-02-01',
    periodEnd: '2027-02-28',
    visibility: 'personal',
    ownerUserId: 'u-1',
    accountIds: ['acc-personal'],
    accountNames: ['Mi Ahorro'],
    categoryIds: ['cat-luz'],
    categoryNames: ['Casa · Electricidad'],
    spentCents: 24_000,
    remainingCents: -4_000,
    percentUsed: 120,
    status: 'exceeded',
    revision: 1,
  },
];

describe('BudgetsPanel', () => {
  it('oculta el alta inicialmente, muestra tarjetas con estado/visibilidad, crea presupuesto en modal y permite editar/eliminar', async () => {
    const user = userEvent.setup();
    const onReferenceDateChange = vi.fn();
    const onCreateBudget = vi.fn().mockResolvedValue(undefined);
    const onUpdateBudget = vi.fn().mockResolvedValue(undefined);
    const onDeleteBudget = vi.fn().mockResolvedValue(undefined);

    render(
      <BudgetsPanel
        currency="EUR"
        accounts={accounts}
        categories={categories}
        budgets={budgets}
        referenceDate="2027-02-17"
        onReferenceDateChange={onReferenceDateChange}
        onCreateBudget={onCreateBudget}
        onUpdateBudget={onUpdateBudget}
        onDeleteBudget={onDeleteBudget}
      />,
    );

    // El formulario de nuevo presupuesto NO está montado inicialmente
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/nombre del presupuesto/i)).not.toBeInTheDocument();

    // Tarjetas de seguimiento con estados warning y exceeded + insignias de visibilidad
    expect(screen.getByText('Gastos Casa')).toBeInTheDocument();
    expect(screen.getByText(/cerca del límite/i)).toBeInTheDocument();
    expect(screen.getByText('Ocio Privado')).toBeInTheDocument();
    expect(screen.getByText(/^superado$/i)).toBeInTheDocument();
    expect(screen.getByText(/^compartido$/i)).toBeInTheDocument();
    expect(screen.getByText(/^personal$/i)).toBeInTheDocument();

    // Abrir modal con el botón contextual
    await user.click(screen.getByRole('button', { name: /\+ nuevo presupuesto/i }));
    const dialog = screen.getByRole('dialog', { name: 'Nuevo presupuesto' });
    expect(
      screen.queryByRole('button', { name: /acceso rápido: nuevo presupuesto/i }),
    ).not.toBeInTheDocument();

    // No ofrece categorías de ingreso en la selección de presupuesto
    expect(
      within(dialog).queryByRole('checkbox', { name: /ingresos/i }),
    ).not.toBeInTheDocument();

    // Error de validación dentro de la modal conserva lo escrito
    await user.type(within(dialog).getByLabelText(/nombre del presupuesto/i), 'Vacaciones');
    await user.click(within(dialog).getByRole('button', { name: /crear presupuesto/i }));
    expect(within(dialog).getByRole('alert')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/nombre del presupuesto/i)).toHaveValue(
      'Vacaciones',
    );

    // Completar presupuesto personalizado seleccionando 2 cuentas y categoría padre Casa
    await user.type(within(dialog).getByLabelText(/límite de gasto/i), '800');
    await user.selectOptions(
      within(dialog).getByLabelText(/periodo del presupuesto/i),
      'custom',
    );
    const startInput = within(dialog).getByLabelText(/fecha de inicio/i);
    await user.clear(startInput);
    await user.type(startInput, '2027-07-01');
    const endInput = within(dialog).getByLabelText(/fecha de fin/i);
    await user.clear(endInput);
    await user.type(endInput, '2027-08-31');

    await user.click(within(dialog).getByRole('checkbox', { name: /cuenta casa/i }));
    await user.click(within(dialog).getByRole('checkbox', { name: /mi ahorro/i }));
    await user.click(
      within(dialog).getByRole('checkbox', { name: /^casa \(incluye subcategorías\)$/i }),
    );
    await user.click(within(dialog).getByRole('button', { name: /crear presupuesto/i }));

    expect(onCreateBudget).toHaveBeenCalledWith({
      name: 'Vacaciones',
      limitCents: 80_000,
      periodType: 'custom',
      startDate: '2027-07-01',
      endDate: '2027-08-31',
      accountIds: ['acc-shared', 'acc-personal'],
      categoryIds: ['cat-casa'],
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(/presupuesto creado/i)).toBeInTheDocument();

    // Reabrir desde el FAB móvil -> formulario limpio
    await user.click(
      screen.getByRole('button', { name: /acceso rápido: nuevo presupuesto/i }),
    );
    const reopened = screen.getByRole('dialog', { name: 'Nuevo presupuesto' });
    expect(within(reopened).getByLabelText(/nombre del presupuesto/i)).toHaveValue('');
    await user.click(within(reopened).getByRole('button', { name: /cancelar/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Editar y eliminar presupuesto existente
    await user.click(screen.getByRole('button', { name: /editar presupuesto gastos casa/i }));
    const editLimit = screen.getByLabelText(/editar límite/i);
    await user.clear(editLimit);
    await user.type(editLimit, '1200');
    await user.click(screen.getByRole('button', { name: /guardar presupuesto/i }));
    expect(onUpdateBudget).toHaveBeenCalledWith(
      expect.objectContaining({
        budgetId: 'b-1',
        limitCents: 120_000,
      }),
    );

    // Eliminar presupuesto requiere confirmación y aclara que los movimientos no se eliminan
    await user.click(screen.getByRole('button', { name: /eliminar presupuesto gastos casa/i }));
    expect(onDeleteBudget).not.toHaveBeenCalled();

    const deleteDialog = screen.getByRole('alertdialog', { name: /eliminar presupuesto/i });
    expect(deleteDialog).toHaveTextContent(/gastos casa/i);
    expect(deleteDialog).toHaveTextContent(/movimientos.*no se eliminan/i);
    await user.click(within(deleteDialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onDeleteBudget).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /eliminar presupuesto gastos casa/i }));
    const deleteDialog2 = screen.getByRole('alertdialog', { name: /eliminar presupuesto/i });
    await user.click(
      within(deleteDialog2).getByRole('button', { name: /eliminar presupuesto/i }),
    );
    expect(onDeleteBudget).toHaveBeenCalledWith('b-1');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('muestra error dentro del diálogo de confirmación si falla eliminar un presupuesto', async () => {
    const user = userEvent.setup();
    const onDeleteBudget = vi
      .fn()
      .mockRejectedValue(new Error('No se pudo borrar el presupuesto.'));

    render(
      <BudgetsPanel
        currency="EUR"
        accounts={accounts}
        categories={categories}
        budgets={budgets}
        referenceDate="2027-02-17"
        onReferenceDateChange={vi.fn()}
        onCreateBudget={vi.fn()}
        onUpdateBudget={vi.fn()}
        onDeleteBudget={onDeleteBudget}
      />,
    );

    await user.click(screen.getByRole('button', { name: /eliminar presupuesto gastos casa/i }));
    const dialog = screen.getByRole('alertdialog', { name: /eliminar presupuesto/i });
    await user.click(
      within(dialog).getByRole('button', { name: /eliminar presupuesto/i }),
    );

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /no se pudo borrar el presupuesto/i,
    );
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('deshabilita el botón y oculta el FAB cuando no hay cuentas activas', () => {
    render(
      <BudgetsPanel
        currency="EUR"
        accounts={[]}
        categories={categories}
        budgets={[]}
        referenceDate="2027-02-17"
        onReferenceDateChange={vi.fn()}
        onCreateBudget={vi.fn()}
        onUpdateBudget={vi.fn()}
        onDeleteBudget={vi.fn()}
      />,
    );

    expect(
      screen.getByRole('button', { name: /\+ nuevo presupuesto/i }),
    ).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: /acceso rápido: nuevo presupuesto/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/crea primero al menos una cuenta activa/i)).toBeInTheDocument();
  });
});
