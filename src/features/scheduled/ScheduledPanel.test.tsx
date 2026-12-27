import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Account } from '../accounts/accountRepository';
import type { Category } from '../categories/categoryRepository';
import type { VisibleScheduledRule } from './scheduledRepository';
import type { PendingOccurrence } from './scheduledService';
import { ScheduledPanel } from './ScheduledPanel';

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
];

const rules: VisibleScheduledRule[] = [
  {
    id: 'rule-1',
    householdId: 'hh-1',
    type: 'expense',
    accountId: 'acc-shared',
    accountName: 'Cuenta Casa',
    accountVisibility: 'shared',
    accountIsArchived: false,
    categoryId: 'cat-luz',
    categoryName: 'Electricidad',
    parentCategoryName: 'Casa',
    name: 'Factura luz',
    expectedAmountCents: 7000,
    recurrence: 'monthly',
    customIntervalValue: null,
    customIntervalUnit: null,
    startDate: '2027-01-05',
    endDate: null,
    dateWindowDays: 4,
    businessDayRule: 'next',
    description: 'Compañía eléctrica',
    isActive: true,
    revision: 1,
  },
];

const pending: PendingOccurrence[] = [
  {
    occurrenceId: '11111111-1111-5111-8111-111111111111',
    scheduledRuleId: 'rule-1',
    occurrenceKey: '2027-01-05',
    expectedDate: '2027-01-05',
    expectedEndDate: '2027-01-09',
    isOverdue: true,
    type: 'expense',
    accountId: 'acc-shared',
    accountName: 'Cuenta Casa',
    accountVisibility: 'shared',
    categoryId: 'cat-luz',
    categoryName: 'Electricidad',
    parentCategoryName: 'Casa',
    name: 'Factura luz',
    expectedAmountCents: 7000,
    description: 'Compañía eléctrica',
  },
];

describe('ScheduledPanel', () => {
  it('oculta el alta de planificación inicialmente, permite confirmar/omitir pendientes y crear reglas en modal con errores y cierre automático', async () => {
    const user = userEvent.setup();
    const onHorizonDaysChange = vi.fn();
    const onCreateRule = vi.fn().mockResolvedValue(undefined);
    const onUpdateRule = vi.fn().mockResolvedValue(undefined);
    const onToggleRuleActive = vi.fn().mockResolvedValue(undefined);
    const onDeleteRule = vi.fn().mockResolvedValue(undefined);
    const onConfirmOccurrence = vi.fn().mockResolvedValue(undefined);
    const onSkipOccurrence = vi.fn().mockResolvedValue(undefined);

    render(
      <ScheduledPanel
        currency="EUR"
        accounts={accounts}
        categories={categories}
        rules={rules}
        pending={pending}
        horizonDays={30}
        onHorizonDaysChange={onHorizonDaysChange}
        onCreateRule={onCreateRule}
        onUpdateRule={onUpdateRule}
        onToggleRuleActive={onToggleRuleActive}
        onDeleteRule={onDeleteRule}
        onConfirmOccurrence={onConfirmOccurrence}
        onSkipOccurrence={onSkipOccurrence}
      />,
    );

    // Formulario de nueva planificación oculto inicialmente
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/nombre de la planificación/i)).not.toBeInTheDocument();

    // Indicador Vencido y rango orientativo
    expect(screen.getByText(/^vencido$/i)).toBeInTheDocument();
    expect(screen.getByText(/2027-01-05 → 2027-01-09/)).toBeInTheDocument();

    // Cambio de horizonte
    await user.selectOptions(screen.getByLabelText(/horizonte/i), '90');
    expect(onHorizonDaysChange).toHaveBeenCalledWith(90);

    // Confirmación inline ajustando importe, fecha, descripción y ticket
    await user.click(screen.getByRole('button', { name: /confirmar factura luz/i }));
    const confirmAmount = screen.getByLabelText(/importe real/i);
    await user.clear(confirmAmount);
    await user.type(confirmAmount, '64,30');
    const confirmDate = screen.getByLabelText(/fecha real/i);
    await user.clear(confirmDate);
    await user.type(confirmDate, '2027-01-07');
    const ticketFile = new File([new Uint8Array([1, 2, 3])], 'luz.jpg', {
      type: 'image/jpeg',
    });
    const confirmFileInput = screen.getByLabelText(/elegir ticket al confirmar/i);
    await user.upload(confirmFileInput, ticketFile);
    await user.click(screen.getByRole('button', { name: /guardar confirmación/i }));

    expect(onConfirmOccurrence).toHaveBeenCalledWith({
      scheduledRuleId: 'rule-1',
      occurrenceKey: '2027-01-05',
      amountCents: 6430,
      transactionDate: '2027-01-07',
      description: 'Compañía eléctrica',
      receiptFile: ticketFile,
    });

    // Omitir pendiente requiere confirmación con nombre y fecha orientativa
    await user.click(screen.getByRole('button', { name: /omitir factura luz/i }));
    expect(onSkipOccurrence).not.toHaveBeenCalled();

    const skipDialog = screen.getByRole('alertdialog', { name: /omitir pendiente/i });
    expect(skipDialog).toHaveTextContent(/factura luz/i);
    expect(skipDialog).toHaveTextContent(/2027-01-05/);
    await user.click(within(skipDialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onSkipOccurrence).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /omitir factura luz/i }));
    const skipDialog2 = screen.getByRole('alertdialog', { name: /omitir pendiente/i });
    await user.click(
      within(skipDialog2).getByRole('button', { name: /omitir pendiente/i }),
    );
    expect(onSkipOccurrence).toHaveBeenCalledWith('rule-1', '2027-01-05');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    // Abrir modal con botón contextual y verificar error dentro de la modal
    await user.click(screen.getByRole('button', { name: /\+ nueva planificación/i }));
    const dialog = screen.getByRole('dialog', { name: 'Nueva planificación' });
    expect(
      screen.queryByRole('button', { name: /acceso rápido: nueva planificación/i }),
    ).not.toBeInTheDocument();

    await user.type(
      within(dialog).getByLabelText(/nombre de la planificación/i),
      'Revisión caldera',
    );
    await user.click(within(dialog).getByRole('button', { name: /crear planificación/i }));
    expect(within(dialog).getByRole('alert')).toBeInTheDocument();
    expect(
      within(dialog).getByLabelText(/nombre de la planificación/i),
    ).toHaveValue('Revisión caldera');

    // Completar regla personalizada con días hábiles -> guarda y cierra modal
    await user.type(within(dialog).getByLabelText(/importe orientativo/i), '120');
    await user.selectOptions(within(dialog).getByLabelText(/periodicidad/i), 'custom');
    await user.clear(within(dialog).getByLabelText(/cada cuántos/i));
    await user.type(within(dialog).getByLabelText(/cada cuántos/i), '6');
    await user.selectOptions(
      within(dialog).getByLabelText(/unidad personalizada/i),
      'months',
    );
    const startInput = within(dialog).getByLabelText(/fecha de inicio/i);
    await user.clear(startInput);
    await user.type(startInput, '2027-02-01');
    await user.clear(within(dialog).getByLabelText(/ventana orientativa/i));
    await user.type(within(dialog).getByLabelText(/ventana orientativa/i), '3');
    await user.selectOptions(within(dialog).getByLabelText(/días hábiles/i), 'previous');
    await user.click(within(dialog).getByRole('button', { name: /crear planificación/i }));

    expect(onCreateRule).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Revisión caldera',
        expectedAmountCents: 12_000,
        recurrence: 'custom',
        customIntervalValue: 6,
        customIntervalUnit: 'months',
        startDate: '2027-02-01',
        dateWindowDays: 3,
        businessDayRule: 'previous',
      }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Abrir de nuevo con FAB móvil -> formulario reiniciado
    await user.click(
      screen.getByRole('button', { name: /acceso rápido: nueva planificación/i }),
    );
    const reopened = screen.getByRole('dialog', { name: 'Nueva planificación' });
    expect(
      within(reopened).getByLabelText(/nombre de la planificación/i),
    ).toHaveValue('');
    await user.click(within(reopened).getByRole('button', { name: /cancelar/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Pausar sigue siendo inmediato (acción recuperable)
    await user.click(screen.getByRole('button', { name: /pausar factura luz/i }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onToggleRuleActive).toHaveBeenCalledWith('rule-1', false);

    // Eliminar regla requiere confirmación aclarando que se conservan movimientos ya confirmados
    await user.click(
      screen.getByRole('button', { name: /eliminar planificación factura luz/i }),
    );
    expect(onDeleteRule).not.toHaveBeenCalled();

    const deleteRuleDialog = screen.getByRole('alertdialog', {
      name: /eliminar planificación/i,
    });
    expect(deleteRuleDialog).toHaveTextContent(/factura luz/i);
    expect(deleteRuleDialog).toHaveTextContent(/movimientos ya confirmados se conservan/i);
    await user.click(within(deleteRuleDialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onDeleteRule).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole('button', { name: /eliminar planificación factura luz/i }),
    );
    const deleteRuleDialog2 = screen.getByRole('alertdialog', {
      name: /eliminar planificación/i,
    });
    await user.click(
      within(deleteRuleDialog2).getByRole('button', { name: /eliminar planificación/i }),
    );
    expect(onDeleteRule).toHaveBeenCalledWith('rule-1');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('mantiene el diálogo abierto con error si falla al eliminar una regla u omitir un pendiente', async () => {
    const user = userEvent.setup();
    const onDeleteRule = vi.fn().mockRejectedValue(new Error('Fallo al borrar regla.'));
    const onSkipOccurrence = vi.fn().mockRejectedValue(new Error('Fallo al omitir.'));

    render(
      <ScheduledPanel
        currency="EUR"
        accounts={accounts}
        categories={categories}
        rules={rules}
        pending={pending}
        horizonDays={30}
        onHorizonDaysChange={vi.fn()}
        onCreateRule={vi.fn()}
        onUpdateRule={vi.fn()}
        onToggleRuleActive={vi.fn()}
        onDeleteRule={onDeleteRule}
        onConfirmOccurrence={vi.fn()}
        onSkipOccurrence={onSkipOccurrence}
      />,
    );

    await user.click(screen.getByRole('button', { name: /omitir factura luz/i }));
    const skipDialog = screen.getByRole('alertdialog', { name: /omitir pendiente/i });
    await user.click(
      within(skipDialog).getByRole('button', { name: /omitir pendiente/i }),
    );
    expect(await within(skipDialog).findByRole('alert')).toHaveTextContent(
      /fallo al omitir/i,
    );
    await user.click(within(skipDialog).getByRole('button', { name: 'Cancelar' }));

    await user.click(
      screen.getByRole('button', { name: /eliminar planificación factura luz/i }),
    );
    const delDialog = screen.getByRole('alertdialog', {
      name: /eliminar planificación/i,
    });
    await user.click(
      within(delDialog).getByRole('button', { name: /eliminar planificación/i }),
    );
    expect(await within(delDialog).findByRole('alert')).toHaveTextContent(
      /fallo al borrar regla/i,
    );
  });

  it('deshabilita el botón y oculta el FAB cuando no hay cuentas activas', () => {
    render(
      <ScheduledPanel
        currency="EUR"
        accounts={[]}
        categories={categories}
        rules={[]}
        pending={[]}
        horizonDays={30}
        onHorizonDaysChange={vi.fn()}
        onCreateRule={vi.fn()}
        onUpdateRule={vi.fn()}
        onToggleRuleActive={vi.fn()}
        onDeleteRule={vi.fn()}
        onConfirmOccurrence={vi.fn()}
        onSkipOccurrence={vi.fn()}
      />,
    );

    expect(
      screen.getByRole('button', { name: /\+ nueva planificación/i }),
    ).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: /acceso rápido: nueva planificación/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/crea primero al menos una cuenta activa/i)).toBeInTheDocument();
  });
});
