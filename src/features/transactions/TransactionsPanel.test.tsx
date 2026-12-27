import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Account } from '../accounts/accountRepository';
import type { Category } from '../categories/categoryRepository';
import type { VisibleTransaction } from './transactionRepository';
import { TransactionsPanel } from './TransactionsPanel';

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

const sampleTransactions: VisibleTransaction[] = [
  {
    id: 'tx-1',
    householdId: 'hh-1',
    type: 'expense',
    accountId: 'acc-shared',
    accountName: 'Cuenta Casa',
    isAccountMasked: false,
    counterpartAccountId: null,
    counterpartAccountName: null,
    isCounterpartMasked: false,
    amountCents: 4590,
    categoryId: 'cat-luz',
    categoryName: 'Electricidad',
    parentCategoryName: 'Casa',
    transactionDate: '2026-12-20',
    description: 'Factura luz',
    createdByUserId: 'u-1',
    createdByUserName: 'Ana',
    recordedAt: '2026-12-20T18:30:00Z',
    revision: 1,
    receiptId: 'rec-luz',
    canMutate: true,
  },
  {
    id: 'tx-masked',
    householdId: 'hh-1',
    type: 'transfer',
    accountId: null,
    accountName: 'Cuenta personal (privada)',
    isAccountMasked: true,
    counterpartAccountId: 'acc-shared',
    counterpartAccountName: 'Cuenta Casa',
    isCounterpartMasked: false,
    amountCents: 50_000,
    categoryId: null,
    categoryName: null,
    parentCategoryName: null,
    transactionDate: '2026-12-21',
    description: 'Aporte mensual',
    createdByUserId: 'u-2',
    createdByUserName: 'Luis',
    recordedAt: '2026-12-21T09:00:00Z',
    revision: 1,
    receiptId: null,
    canMutate: false,
  },
];

describe('TransactionsPanel', () => {
  it('oculta el formulario de alta inicialmente, permite crear gasto y transferencia en modal, filtrar y editar/eliminar los editables', async () => {
    const user = userEvent.setup();
    const onCreateTransaction = vi.fn().mockResolvedValue(undefined);
    const onUpdateTransaction = vi.fn().mockResolvedValue(undefined);
    const onDeleteTransaction = vi.fn().mockResolvedValue(undefined);
    const onFiltersChange = vi.fn();

    render(
      <TransactionsPanel
        currency="EUR"
        accounts={accounts}
        balances={{ 'acc-shared': 145_410, 'acc-personal': 50_000 }}
        categories={categories}
        transactions={sampleTransactions}
        filters={{}}
        onFiltersChange={onFiltersChange}
        onCreateTransaction={onCreateTransaction}
        onUpdateTransaction={onUpdateTransaction}
        onDeleteTransaction={onDeleteTransaction}
      />,
    );

    // El formulario de creación NO está montado por defecto
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/tipo de movimiento/i)).not.toBeInTheDocument();

    // Muestra autoría, categoría jerárquica y transferencia enmascarada sin botones de mutación
    expect(screen.getByText('Factura luz')).toBeInTheDocument();
    expect(screen.getByText(/registrado por ana/i)).toBeInTheDocument();
    expect(
      screen.getByText(/casa · electricidad/i, { selector: 'span' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/cuenta personal \(privada\)/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /editar aporte mensual/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /eliminar aporte mensual/i })).not.toBeInTheDocument();

    // Abrir modal desde el botón contextual
    await user.click(screen.getByRole('button', { name: /\+ añadir movimiento/i }));
    const dialog = screen.getByRole('dialog', { name: 'Nuevo movimiento' });
    // El FAB móvil se oculta mientras la modal está abierta
    expect(
      screen.queryByRole('button', { name: /acceso rápido: añadir movimiento/i }),
    ).not.toBeInTheDocument();

    // Error de validación se muestra dentro de la modal y conserva el texto introducido
    await user.type(within(dialog).getByLabelText(/descripción/i), 'Recibo extra');
    await user.click(within(dialog).getByRole('button', { name: /registrar movimiento/i }));
    expect(within(dialog).getByRole('alert')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/descripción/i)).toHaveValue('Recibo extra');
    expect(onCreateTransaction).not.toHaveBeenCalled();

    // Completar gasto válido -> guarda, cierra modal y muestra feedback en la vista principal
    await user.type(within(dialog).getByLabelText(/^importe/i), '32,50');
    await user.selectOptions(within(dialog).getByLabelText(/^cuenta$/i), 'acc-shared');
    await user.selectOptions(within(dialog).getByLabelText(/^categoría$/i), 'cat-luz');
    const dateInput = within(dialog).getByLabelText(/^fecha$/i);
    await user.clear(dateInput);
    await user.type(dateInput, '2026-12-27');
    await user.click(within(dialog).getByRole('button', { name: /registrar movimiento/i }));

    expect(onCreateTransaction).toHaveBeenCalledWith({
      type: 'expense',
      accountId: 'acc-shared',
      counterpartAccountId: null,
      amountCents: 3250,
      categoryId: 'cat-luz',
      transactionDate: '2026-12-27',
      description: 'Recibo extra',
      receiptFile: null,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(/movimiento registrado/i)).toBeInTheDocument();

    // Abrir modal desde el FAB móvil: el formulario aparece limpio
    await user.click(
      screen.getByRole('button', { name: /acceso rápido: añadir movimiento/i }),
    );
    const secondDialog = screen.getByRole('dialog', { name: 'Nuevo movimiento' });
    expect(within(secondDialog).getByLabelText(/^importe/i)).toHaveValue('');
    expect(within(secondDialog).getByLabelText(/descripción/i)).toHaveValue('');

    // Cambiar a modo Transferencia y registrar
    await user.selectOptions(
      within(secondDialog).getByLabelText(/tipo de movimiento/i),
      'transfer',
    );
    await user.type(within(secondDialog).getByLabelText(/^importe/i), '100');
    await user.selectOptions(
      within(secondDialog).getByLabelText(/cuenta origen/i),
      'acc-personal',
    );
    await user.selectOptions(
      within(secondDialog).getByLabelText(/cuenta destino/i),
      'acc-shared',
    );
    await user.click(
      within(secondDialog).getByRole('button', { name: /registrar movimiento/i }),
    );

    expect(onCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'transfer',
        accountId: 'acc-personal',
        counterpartAccountId: 'acc-shared',
        amountCents: 10_000,
        categoryId: null,
      }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Filtrar por categoría padre
    await user.selectOptions(screen.getByLabelText(/filtrar por categoría/i), 'cat-casa');
    expect(onFiltersChange).toHaveBeenCalledWith({ categoryId: 'cat-casa' });

    // Editar y eliminar movimiento editable
    await user.click(screen.getByRole('button', { name: /editar factura luz/i }));
    const editAmount = screen.getByLabelText(/editar importe/i);
    await user.clear(editAmount);
    await user.type(editAmount, '50.00');
    await user.click(screen.getByRole('button', { name: /guardar movimiento/i }));
    expect(onUpdateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionId: 'tx-1',
        amountCents: 5000,
      }),
    );

    // Eliminar movimiento requiere confirmación y avisa del ticket adjunto en cascada
    await user.click(screen.getByRole('button', { name: /eliminar factura luz/i }));
    expect(onDeleteTransaction).not.toHaveBeenCalled();

    const deleteDialog = screen.getByRole('alertdialog', { name: /eliminar movimiento/i });
    expect(deleteDialog).toHaveTextContent(/factura luz/i);
    expect(deleteDialog).toHaveTextContent(/cuenta casa/i);
    expect(deleteDialog).toHaveTextContent(/45,90/);
    expect(deleteDialog).toHaveTextContent(/ticket adjunto/i);

    // Cancelar cierra el diálogo sin eliminar
    await user.click(within(deleteDialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onDeleteTransaction).not.toHaveBeenCalled();

    // Confirmar ejecuta onDeleteTransaction y cierra el diálogo
    await user.click(screen.getByRole('button', { name: /eliminar factura luz/i }));
    const deleteDialog2 = screen.getByRole('alertdialog', { name: /eliminar movimiento/i });
    await user.click(
      within(deleteDialog2).getByRole('button', { name: /eliminar movimiento/i }),
    );
    expect(onDeleteTransaction).toHaveBeenCalledWith('tx-1');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('no muestra aviso de ticket cuando el movimiento no tiene ticket y muestra error dentro del diálogo si falla el borrado', async () => {
    const user = userEvent.setup();
    const onDeleteTransaction = vi
      .fn()
      .mockRejectedValue(new Error('Error al eliminar movimiento.'));

    const txWithoutReceipt: VisibleTransaction = {
      ...sampleTransactions[0],
      id: 'tx-no-rec',
      description: 'Panadería',
      receiptId: null,
    };

    render(
      <TransactionsPanel
        currency="EUR"
        accounts={accounts}
        balances={{ 'acc-shared': 100_000 }}
        categories={categories}
        transactions={[txWithoutReceipt]}
        filters={{}}
        onFiltersChange={vi.fn()}
        onCreateTransaction={vi.fn()}
        onUpdateTransaction={vi.fn()}
        onDeleteTransaction={onDeleteTransaction}
      />,
    );

    await user.click(screen.getByRole('button', { name: /eliminar panadería/i }));
    const dialog = screen.getByRole('alertdialog', { name: /eliminar movimiento/i });
    expect(dialog).toHaveTextContent(/panadería/i);
    expect(dialog).toHaveTextContent(/cuenta casa/i);
    expect(dialog).not.toHaveTextContent(/ticket adjunto/i);

    await user.click(within(dialog).getByRole('button', { name: /eliminar movimiento/i }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /error al eliminar movimiento/i,
    );
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('deshabilita el botón de añadir y oculta el FAB cuando no hay cuentas activas', () => {
    render(
      <TransactionsPanel
        currency="EUR"
        accounts={[]}
        balances={{}}
        categories={categories}
        transactions={[]}
        filters={{}}
        onFiltersChange={vi.fn()}
        onCreateTransaction={vi.fn()}
        onUpdateTransaction={vi.fn()}
        onDeleteTransaction={vi.fn()}
      />,
    );

    expect(
      screen.getByRole('button', { name: /\+ añadir movimiento/i }),
    ).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: /acceso rápido: añadir movimiento/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/crea primero al menos una cuenta/i)).toBeInTheDocument();
  });

  it('expone controles de cámara (capture=environment) y archivo en la modal, botón Ver ticket y desbloqueo de clave maestra', async () => {
    const user = userEvent.setup();
    const onCreateTransaction = vi.fn().mockResolvedValue(undefined);
    const onUnlockMasterKey = vi.fn().mockResolvedValue(true);
    const onLoadReceipt = vi.fn().mockResolvedValue({
      metadata: {
        id: 'rec-luz',
        householdId: 'hh-1',
        transactionId: 'tx-1',
        mimeType: 'image/webp',
        byteSize: 1024,
        encryptedByteSize: 1053,
        width: 400,
        height: 300,
        sha256: 'b'.repeat(64),
        localStatus: 'local_only',
        revision: 1,
        createdAt: '2026-12-20T18:30:00Z',
        updatedAt: '2026-12-20T18:30:00Z',
      },
      bytes: new Uint8Array(new ArrayBuffer(4)),
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ticket-luz');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    render(
      <TransactionsPanel
        currency="EUR"
        accounts={accounts}
        balances={{ 'acc-shared': 145_410 }}
        categories={categories}
        transactions={sampleTransactions}
        filters={{}}
        masterKeyUnlocked={false}
        onUnlockMasterKey={onUnlockMasterKey}
        onLoadReceipt={onLoadReceipt}
        onFiltersChange={vi.fn()}
        onCreateTransaction={onCreateTransaction}
        onUpdateTransaction={vi.fn()}
        onDeleteTransaction={vi.fn()}
      />,
    );

    // Banner de desbloqueo de clave maestra visible cuando masterKeyUnlocked=false
    const unlockInput = screen.getByLabelText(/clave maestra del hogar/i);
    await user.type(unlockInput, 'mi-clave-hogar');
    await user.click(screen.getByRole('button', { name: /desbloquear clave/i }));
    expect(onUnlockMasterKey).toHaveBeenCalledWith('mi-clave-hogar');

    // Abrir modal para adjuntar ticket al crear movimiento
    await user.click(screen.getByRole('button', { name: /\+ añadir movimiento/i }));
    const dialog = screen.getByRole('dialog', { name: 'Nuevo movimiento' });

    const cameraInput = within(dialog).getByLabelText(/tomar foto del ticket/i);
    expect(cameraInput).toHaveAttribute('accept', 'image/*');
    expect(cameraInput).toHaveAttribute('capture', 'environment');

    const fileInput = within(dialog).getByLabelText(/elegir imagen del ticket/i);
    expect(fileInput).toHaveAttribute('accept', 'image/*');
    expect(fileInput).not.toHaveAttribute('capture');

    const ticketFile = new File([new Uint8Array([1, 2, 3])], 'ticket.jpg', {
      type: 'image/jpeg',
    });
    await user.upload(fileInput, ticketFile);
    expect(within(dialog).getByText(/ticket\.jpg/i)).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/^importe/i), '12,00');
    await user.click(within(dialog).getByRole('button', { name: /registrar movimiento/i }));
    expect(onCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        amountCents: 1200,
        receiptFile: ticketFile,
      }),
    );

    // Botón Ver ticket en el movimiento con receiptId
    await user.click(screen.getByRole('button', { name: /ver ticket de factura luz/i }));
    expect(await screen.findByRole('img', { name: /ticket de factura luz/i })).toBeInTheDocument();
  });
});
