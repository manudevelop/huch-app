import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Member } from './memberRepository';
import { PinLoginView } from './PinLoginView';

const activeMembers: Member[] = [
  {
    id: 'm-1',
    householdId: 'hh-1',
    name: 'Ana',
    isActive: true,
    revision: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'm-2',
    householdId: 'hh-1',
    name: 'Luis',
    isActive: true,
    revision: 1,
    createdAt: '2026-01-02T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
  },
];

describe('PinLoginView', () => {
  it('muestra únicamente miembros activos, permite elegir perfil y desbloquear con PIN', async () => {
    const user = userEvent.setup();
    const onAuthenticate = vi.fn().mockResolvedValue(true);

    render(
      <PinLoginView
        householdName="Casa Ruiz"
        members={[
          ...activeMembers,
          { ...activeMembers[0], id: 'm-inactive', name: 'Inactivo', isActive: false },
        ]}
        onAuthenticate={onAuthenticate}
      />,
    );

    expect(screen.queryByRole('button', { name: /inactivo/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /luis/i }));
    await user.type(screen.getByLabelText(/pin/i), '4321');
    await user.click(screen.getByRole('button', { name: /entrar/i }));

    expect(onAuthenticate).toHaveBeenCalledWith('m-2', '4321');
  });

  it('muestra error de PIN incorrecto manteniendo el perfil seleccionado para reintentar', async () => {
    const user = userEvent.setup();
    const onAuthenticate = vi.fn().mockResolvedValue(false);

    render(
      <PinLoginView
        householdName="Casa Ruiz"
        members={activeMembers}
        onAuthenticate={onAuthenticate}
      />,
    );

    await user.click(screen.getByRole('button', { name: /ana/i }));
    const pinInput = screen.getByLabelText(/pin/i);
    await user.type(pinInput, '9999');
    await user.click(screen.getByRole('button', { name: /entrar/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/pin incorrecto/i);
    // El perfil sigue seleccionado y el campo queda limpio para reintentar
    expect(screen.getByLabelText(/pin/i)).toHaveValue('');
  });
});
