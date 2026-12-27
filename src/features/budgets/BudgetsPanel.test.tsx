import { render, screen } from '@testing-library/react';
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
  it('muestra tarjetas con estado/visibilidad, permite cambiar fecha, crear presupuesto multicuentas/multicategorías (custom) y editar/eliminar', async () => {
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

    // Tarjetas de seguimiento con estados warning y exceeded + insignias de visibilidad
    expect(screen.getByText('Gastos Casa')).toBeInTheDocument();
    expect(screen.getByText(/cerca del límite/i)).toBeInTheDocument();
    expect(screen.getByText('Ocio Privado')).toBeInTheDocument();
    expect(screen.getByText(/^superado$/i)).toBeInTheDocument();
    expect(screen.getByText(/^compartido$/i)).toBeInTheDocument();
    expect(screen.getByText(/^personal$/i)).toBeInTheDocument();

    // No ofrece categorías de ingreso en la selección de presupuesto
    expect(screen.queryByRole('checkbox', { name: /ingresos/i })).not.toBeInTheDocument();

    // Crear presupuesto personalizado seleccionando 2 cuentas y categoría padre Casa
    await user.type(screen.getByLabelText(/nombre del presupuesto/i), 'Vacaciones');
    await user.type(screen.getByLabelText(/límite de gasto/i), '800');
    await user.selectOptions(screen.getByLabelText(/periodo del presupuesto/i), 'custom');
    const startInput = screen.getByLabelText(/fecha de inicio/i);
    await user.clear(startInput);
    await user.type(startInput, '2027-07-01');
    const endInput = screen.getByLabelText(/fecha de fin/i);
    await user.clear(endInput);
    await user.type(endInput, '2027-08-31');

    await user.click(screen.getByRole('checkbox', { name: /cuenta casa/i }));
    await user.click(screen.getByRole('checkbox', { name: /mi ahorro/i }));
    await user.click(screen.getByRole('checkbox', { name: /^casa \(incluye subcategorías\)$/i }));
    await user.click(screen.getByRole('button', { name: /crear presupuesto/i }));

    expect(onCreateBudget).toHaveBeenCalledWith({
      name: 'Vacaciones',
      limitCents: 80_000,
      periodType: 'custom',
      startDate: '2027-07-01',
      endDate: '2027-08-31',
      accountIds: ['acc-shared', 'acc-personal'],
      categoryIds: ['cat-casa'],
    });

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

    await user.click(screen.getByRole('button', { name: /eliminar presupuesto gastos casa/i }));
    expect(onDeleteBudget).toHaveBeenCalledWith('b-1');
  });
});
