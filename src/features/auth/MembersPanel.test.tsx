import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Household } from '../household/householdRepository';
import { HouseholdSettingsCard } from '../household/HouseholdSettingsCard';
import type { Member } from './memberRepository';
import { MembersPanel } from './MembersPanel';

const household: Household = {
  id: 'hh-1',
  name: 'Casa Ruiz',
  currency: 'EUR',
  revision: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const ana: Member = {
  id: 'm-1',
  householdId: 'hh-1',
  name: 'Ana',
  isActive: true,
  revision: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const luis: Member = {
  id: 'm-2',
  householdId: 'hh-1',
  name: 'Luis',
  isActive: true,
  revision: 1,
  createdAt: '2026-01-02T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
};

describe('HouseholdSettingsCard y MembersPanel', () => {
  it('muestra nombre y moneda del hogar y permite actualizar el nombre', async () => {
    const user = userEvent.setup();
    const onRenameHousehold = vi.fn().mockResolvedValue(undefined);

    render(
      <HouseholdSettingsCard
        household={household}
        onRenameHousehold={onRenameHousehold}
      />,
    );

    expect(screen.getByText(/EUR/)).toBeInTheDocument();
    const input = screen.getByLabelText(/nombre del hogar/i);
    await user.clear(input);
    await user.type(input, 'Hogar Principal');
    await user.click(screen.getByRole('button', { name: /guardar nombre/i }));

    expect(onRenameHousehold).toHaveBeenCalledWith('Hogar Principal');
  });

  it('permite añadir miembro, renombrar, cambiar PIN propio, restablecer PIN ajeno y desactivar', async () => {
    const user = userEvent.setup();
    const onAddMember = vi.fn().mockResolvedValue(undefined);
    const onRenameMember = vi.fn().mockResolvedValue(undefined);
    const onChangeOwnPin = vi.fn().mockResolvedValue(undefined);
    const onResetMemberPin = vi.fn().mockResolvedValue(undefined);
    const onDeactivateMember = vi.fn().mockResolvedValue(undefined);

    render(
      <MembersPanel
        currentUser={ana}
        members={[ana, luis]}
        onAddMember={onAddMember}
        onRenameMember={onRenameMember}
        onChangeOwnPin={onChangeOwnPin}
        onResetMemberPin={onResetMemberPin}
        onDeactivateMember={onDeactivateMember}
      />,
    );

    // Alta de nuevo miembro
    await user.type(screen.getByLabelText(/nombre del nuevo miembro/i), 'Sofía');
    await user.type(screen.getByLabelText(/pin inicial/i), '7788');
    await user.click(screen.getByRole('button', { name: /añadir miembro/i }));
    expect(onAddMember).toHaveBeenCalledWith('Sofía', '7788');

    // Cambiar PIN propio (de Ana)
    await user.click(screen.getByRole('button', { name: /cambiar mi pin/i }));
    await user.type(screen.getByLabelText(/pin actual/i), '1234');
    await user.type(screen.getByLabelText(/nuevo pin/i), '4321');
    await user.click(screen.getByRole('button', { name: /actualizar pin/i }));
    expect(onChangeOwnPin).toHaveBeenCalledWith('1234', '4321');

    // Restablecer PIN de otro miembro (Luis)
    await user.click(screen.getByRole('button', { name: /restablecer pin de luis/i }));
    await user.type(screen.getByLabelText(/nuevo pin para luis/i), '9876');
    await user.click(screen.getByRole('button', { name: /guardar nuevo pin/i }));
    expect(onResetMemberPin).toHaveBeenCalledWith('m-2', '9876');

    // Renombrar a Luis
    await user.click(screen.getByRole('button', { name: /renombrar a luis/i }));
    const renameInput = screen.getByLabelText(/nuevo nombre para luis/i);
    await user.clear(renameInput);
    await user.type(renameInput, 'Luisito');
    await user.click(screen.getByRole('button', { name: /confirmar nombre/i }));
    expect(onRenameMember).toHaveBeenCalledWith('m-2', 'Luisito');

    // Desactivar a Luis
    await user.click(screen.getByRole('button', { name: /desactivar a luis/i }));
    expect(onDeactivateMember).toHaveBeenCalledWith('m-2');
  });

  it('bloquea la desactivación cuando solo queda un miembro activo', () => {
    render(
      <MembersPanel
        currentUser={ana}
        members={[ana]}
        onAddMember={vi.fn()}
        onRenameMember={vi.fn()}
        onChangeOwnPin={vi.fn()}
        onResetMemberPin={vi.fn()}
        onDeactivateMember={vi.fn()}
      />,
    );

    const deactivateBtn = screen.getByRole('button', { name: /desactivar a ana/i });
    expect(deactivateBtn).toBeDisabled();
  });
});
