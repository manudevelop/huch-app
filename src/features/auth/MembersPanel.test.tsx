import { render, screen, within } from '@testing-library/react';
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

  it('oculta el alta de conviviente inicialmente, permite añadir miembro en modal y gestionar PIN/renombrado/desactivación inline', async () => {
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

    // Formulario de añadir conviviente oculto inicialmente
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/nombre del nuevo miembro/i)).not.toBeInTheDocument();

    // Abrir modal con botón contextual y probar error de PIN inválido dentro de la modal
    await user.click(screen.getByRole('button', { name: /\+ añadir conviviente/i }));
    const dialog = screen.getByRole('dialog', { name: 'Añadir conviviente' });
    expect(
      screen.queryByRole('button', { name: /acceso rápido: añadir conviviente/i }),
    ).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/nombre del nuevo miembro/i), 'Sofía');
    await user.type(within(dialog).getByLabelText(/pin inicial/i), '12');
    await user.click(within(dialog).getByRole('button', { name: /añadir miembro/i }));
    expect(within(dialog).getByRole('alert')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/nombre del nuevo miembro/i)).toHaveValue('Sofía');
    expect(onAddMember).not.toHaveBeenCalled();

    // Corregir PIN y guardar -> cierra modal y muestra feedback
    const pinInput = within(dialog).getByLabelText(/pin inicial/i);
    await user.clear(pinInput);
    await user.type(pinInput, '7788');
    await user.click(within(dialog).getByRole('button', { name: /añadir miembro/i }));
    expect(onAddMember).toHaveBeenCalledWith('Sofía', '7788');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(/miembro añadido correctamente/i)).toBeInTheDocument();

    // Reabrir desde el FAB móvil -> limpio y cerrar con Cancelar
    await user.click(
      screen.getByRole('button', { name: /acceso rápido: añadir conviviente/i }),
    );
    const reopened = screen.getByRole('dialog', { name: 'Añadir conviviente' });
    expect(within(reopened).getByLabelText(/nombre del nuevo miembro/i)).toHaveValue('');
    await user.click(within(reopened).getByRole('button', { name: /cancelar/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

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

    // Desactivar a Luis requiere confirmación indicando su nombre
    await user.click(screen.getByRole('button', { name: /desactivar a luis/i }));
    expect(onDeactivateMember).not.toHaveBeenCalled();

    const deactivateDialog = screen.getByRole('alertdialog', {
      name: /desactivar conviviente/i,
    });
    expect(deactivateDialog).toHaveTextContent(/luis/i);
    expect(deactivateDialog).toHaveTextContent(/dejará de poder iniciar sesión/i);
    expect(deactivateDialog).not.toHaveTextContent(/cerrará tu sesión/i);
    await user.click(within(deactivateDialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onDeactivateMember).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /desactivar a luis/i }));
    const deactivateDialog2 = screen.getByRole('alertdialog', {
      name: /desactivar conviviente/i,
    });
    await user.click(
      within(deactivateDialog2).getByRole('button', { name: /desactivar conviviente/i }),
    );
    expect(onDeactivateMember).toHaveBeenCalledWith('m-2');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('muestra aviso de cierre de sesión inmediato al desactivarse a sí mismo y error dentro del diálogo si falla', async () => {
    const user = userEvent.setup();
    const onDeactivateMember = vi
      .fn()
      .mockRejectedValue(new Error('No se pudo desactivar el perfil.'));

    render(
      <MembersPanel
        currentUser={ana}
        members={[ana, luis]}
        onAddMember={vi.fn()}
        onRenameMember={vi.fn()}
        onChangeOwnPin={vi.fn()}
        onResetMemberPin={vi.fn()}
        onDeactivateMember={onDeactivateMember}
      />,
    );

    await user.click(screen.getByRole('button', { name: /desactivar a ana/i }));
    const dialog = screen.getByRole('alertdialog', { name: /desactivar conviviente/i });
    expect(dialog).toHaveTextContent(/ana/i);
    expect(dialog).toHaveTextContent(/cerrará tu sesión inmediatamente/i);

    await user.click(
      within(dialog).getByRole('button', { name: /desactivar conviviente/i }),
    );
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /no se pudo desactivar el perfil/i,
    );
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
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
