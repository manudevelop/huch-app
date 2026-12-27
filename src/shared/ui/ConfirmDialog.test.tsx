import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';

describe('ConfirmDialog', () => {
  afterEach(() => {
    document.body.style.overflow = '';
  });

  it('no renderiza nada cuando isOpen es false', () => {
    render(
      <ConfirmDialog
        isOpen={false}
        title="Eliminar registro"
        description="Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
  });

  it('renderiza alertdialog accesible con aria-labelledby, aria-describedby, foco inicial en Cancelar y z-[60]', () => {
    render(
      <ConfirmDialog
        isOpen={true}
        title="Eliminar movimiento"
        description="Vas a eliminar Compra semanal (-45,20 €)."
        warning="Este movimiento tiene un ticket adjunto que también se eliminará."
        confirmLabel="Eliminar movimiento"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('alertdialog', { name: 'Eliminar movimiento' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription(
      /Vas a eliminar Compra semanal.*también se eliminará/i,
    );
    expect(dialog.className).toContain('z-[60]');
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('cancela con el botón Cancelar, tecla Escape (deteniendo propagación) o clic en backdrop y confirma con el botón destructivo', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const parentEscapeListener = vi.fn();
    window.addEventListener('keydown', parentEscapeListener);

    try {
      render(
        <ConfirmDialog
          isOpen={true}
          title="Eliminar presupuesto"
          description="Se eliminará el presupuesto Comida."
          confirmLabel="Eliminar presupuesto"
          onConfirm={onConfirm}
          onCancel={onCancel}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Cancelar' }));
      expect(onCancel).toHaveBeenCalledTimes(1);

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onCancel).toHaveBeenCalledTimes(2);
      expect(parentEscapeListener).not.toHaveBeenCalled();

      // Clic en el texto interior NO debe cancelar
      await user.click(screen.getByText(/Se eliminará el presupuesto Comida/i));
      expect(onCancel).toHaveBeenCalledTimes(2);

      // Clic en el backdrop SÍ cancela
      fireEvent.click(screen.getByRole('alertdialog', { name: 'Eliminar presupuesto' }));
      expect(onCancel).toHaveBeenCalledTimes(3);

      await user.click(screen.getByRole('button', { name: 'Eliminar presupuesto' }));
      expect(onConfirm).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('keydown', parentEscapeListener);
    }
  });

  it('bloquea cierre y deshabilita botones mientras busy es true y muestra error accesible', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    render(
      <ConfirmDialog
        isOpen={true}
        title="Eliminar ticket"
        description="El movimiento se conservará."
        confirmLabel="Eliminar ticket"
        busy={true}
        error="No se pudo eliminar el ticket."
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    const cancelBtn = screen.getByRole('button', { name: 'Cancelar' });
    const confirmBtn = screen.getByRole('button', { name: 'Eliminar ticket' });
    expect(cancelBtn).toBeDisabled();
    expect(confirmBtn).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'No se pudo eliminar el ticket.',
    );

    await user.click(cancelBtn);
    await user.click(confirmBtn);
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByRole('alertdialog', { name: 'Eliminar ticket' }));

    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('restaura el overflow previo del body al cerrar o desmontar', () => {
    document.body.style.overflow = 'auto';
    const { rerender, unmount } = render(
      <ConfirmDialog
        isOpen={true}
        title="Desactivar conviviente"
        description="Luis dejará de poder iniciar sesión."
        confirmLabel="Desactivar conviviente"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(document.body.style.overflow).toBe('hidden');

    rerender(
      <ConfirmDialog
        isOpen={false}
        title="Desactivar conviviente"
        description="Luis dejará de poder iniciar sesión."
        confirmLabel="Desactivar conviviente"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(document.body.style.overflow).toBe('auto');

    rerender(
      <ConfirmDialog
        isOpen={true}
        title="Desactivar conviviente"
        description="Luis dejará de poder iniciar sesión."
        confirmLabel="Desactivar conviviente"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(document.body.style.overflow).toBe('hidden');

    unmount();
    expect(document.body.style.overflow).toBe('auto');
  });
});
