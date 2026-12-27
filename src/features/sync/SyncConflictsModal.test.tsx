import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SyncConflictsModal } from './SyncConflictsModal';
import type { SyncConflict } from './syncTypes';

const sampleConflicts: SyncConflict[] = [
  {
    id: 'conf-1',
    householdId: 'hh-1',
    entityType: 'transaction',
    entityId: '11111111-1111-5111-8111-111111111111',
    reason: 'deterministic_occurrence_collision',
    localPayload: {
      id: '11111111-1111-5111-8111-111111111111',
      householdId: 'hh-1',
      type: 'expense',
      accountId: 'acc-1',
      counterpartAccountId: null,
      amountCents: 6430,
      categoryId: null,
      transactionDate: '2027-01-06',
      description: 'Luz enero real',
      createdByUserId: 'u-2',
      recordedAt: '2027-01-06T10:00:00Z',
      isDeleted: false,
      revision: 1,
      createdAt: '2027-01-06T10:00:00Z',
      updatedAt: '2027-01-06T10:00:00Z',
    },
    remotePayload: {
      id: '11111111-1111-5111-8111-111111111111',
      householdId: 'hh-1',
      type: 'expense',
      accountId: 'acc-1',
      counterpartAccountId: null,
      amountCents: 7000,
      categoryId: null,
      transactionDate: '2027-01-05',
      description: 'Luz enero estimada',
      createdByUserId: 'u-1',
      recordedAt: '2027-01-05T10:00:00Z',
      isDeleted: false,
      revision: 1,
      createdAt: '2027-01-05T10:00:00Z',
      updatedAt: '2027-01-05T10:00:00Z',
    },
    remoteRevision: 1,
    visibility: 'shared',
    ownerUserId: null,
    status: 'open',
    resolvedChoice: null,
    createdAt: '2027-01-06T12:00:00Z',
    resolvedAt: null,
  },
];

describe('SyncConflictsModal', () => {
  it('muestra versión local y remota lado a lado y permite elegir local o remota', async () => {
    const user = userEvent.setup();
    const onResolveConflict = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <SyncConflictsModal
        isOpen={true}
        currency="EUR"
        conflicts={sampleConflicts}
        onResolveConflict={onResolveConflict}
        onClose={onClose}
      />,
    );

    const dialog = screen.getByRole('dialog', {
      name: /conflictos de sincronización/i,
    });
    expect(within(dialog).getByText(/colisión de pendiente/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/luz enero real/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/64,30/)).toBeInTheDocument();
    expect(within(dialog).getByText(/luz enero estimada/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/70,00/)).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', { name: /elegir versión local/i }),
    );
    expect(onResolveConflict).toHaveBeenCalledWith('conf-1', 'local');

    await user.click(
      within(dialog).getByRole('button', { name: /elegir versión remota/i }),
    );
    expect(onResolveConflict).toHaveBeenCalledWith('conf-1', 'remote');
  });

  it('muestra mensaje vacío cuando no quedan conflictos abiertos y permite cerrar', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <SyncConflictsModal
        isOpen={true}
        currency="EUR"
        conflicts={[]}
        onResolveConflict={vi.fn()}
        onClose={onClose}
      />,
    );

    expect(
      screen.getByText(/no quedan conflictos pendientes/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /cerrar/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
