import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Account } from './accountRepository';
import { AccountsPanel } from './AccountsPanel';

const sharedAccount: Account = {
  id: 'acc-1',
  householdId: 'hh-1',
  name: 'Cuenta Casa',
  type: 'checking',
  visibility: 'shared',
  ownerUserId: null,
  initialBalanceCents: 150_050,
  isArchived: false,
  revision: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const personalAccount: Account = {
  id: 'acc-2',
  householdId: 'hh-1',
  name: 'Mi Ahorro',
  type: 'savings',
  visibility: 'personal',
  ownerUserId: 'u-1',
  initialBalanceCents: 30_000,
  isArchived: false,
  revision: 1,
  createdAt: '2026-01-02T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
};

const archivedAccount: Account = {
  ...sharedAccount,
  id: 'acc-3',
  name: 'Cuenta Antigua',
  isArchived: true,
};

describe('AccountsPanel', () => {
  it('agrupa cuentas compartidas y personales, crea nuevas cuentas y permite editar/archivar', async () => {
    const user = userEvent.setup();
    const onCreateAccount = vi.fn().mockResolvedValue(undefined);
    const onUpdateAccount = vi.fn().mockResolvedValue(undefined);
    const onArchiveAccount = vi.fn().mockResolvedValue(undefined);
    const onRestoreAccount = vi.fn().mockResolvedValue(undefined);

    render(
      <AccountsPanel
        currency="EUR"
        accounts={[sharedAccount, personalAccount, archivedAccount]}
        balances={{ 'acc-1': 175_050, 'acc-2': 30_000 }}
        onCreateAccount={onCreateAccount}
        onUpdateAccount={onUpdateAccount}
        onArchiveAccount={onArchiveAccount}
        onRestoreAccount={onRestoreAccount}
      />,
    );

    expect(screen.getByText('Cuenta Casa')).toBeInTheDocument();
    expect(screen.getByText(/1\.?750,50/)).toBeInTheDocument();
    expect(screen.getByText('Mi Ahorro')).toBeInTheDocument();
    // Archivadas ocultas por defecto
    expect(screen.queryByText('Cuenta Antigua')).not.toBeInTheDocument();

    // Crear nueva cuenta personal con saldo decimal
    await user.type(screen.getByLabelText(/nombre de la cuenta/i), 'Cartera Efectivo');
    await user.selectOptions(screen.getByLabelText(/tipo de cuenta/i), 'cash');
    await user.selectOptions(screen.getByLabelText(/visibilidad/i), 'personal');
    const balanceInput = screen.getByLabelText(/saldo inicial/i);
    await user.clear(balanceInput);
    await user.type(balanceInput, '120,50');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(onCreateAccount).toHaveBeenCalledWith({
      name: 'Cartera Efectivo',
      type: 'cash',
      visibility: 'personal',
      initialBalanceCents: 12_050,
    });

    // Editar cuenta existente
    await user.click(screen.getByRole('button', { name: /editar cuenta casa/i }));
    const editName = screen.getByLabelText(/editar nombre de cuenta casa/i);
    await user.clear(editName);
    await user.type(editName, 'Gastos Comunes');
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }));
    expect(onUpdateAccount).toHaveBeenCalledWith({
      accountId: 'acc-1',
      name: 'Gastos Comunes',
      type: 'checking',
      initialBalanceCents: 150_050,
    });

    // Archivar cuenta
    await user.click(screen.getByRole('button', { name: /archivar mi ahorro/i }));
    expect(onArchiveAccount).toHaveBeenCalledWith('acc-2');

    // Mostrar archivadas y restaurar
    await user.click(screen.getByLabelText(/mostrar archivadas/i));
    expect(screen.getByText('Cuenta Antigua')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /restaurar cuenta antigua/i }));
    expect(onRestoreAccount).toHaveBeenCalledWith('acc-3');
  });
});
