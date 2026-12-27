import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Modal } from './Modal';

describe('Modal', () => {
  afterEach(() => {
    document.body.style.overflow = '';
  });

  it('no renderiza nada cuando isOpen es false', () => {
    render(
      <Modal isOpen={false} title="Nuevo registro" onClose={vi.fn()}>
        <p>Contenido oculto</p>
      </Modal>,
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Contenido oculto')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
  });

  it('renderiza diálogo accesible con título, aria-labelledby y bloquea el scroll del body', () => {
    const { rerender } = render(
      <Modal isOpen={true} title="Nuevo movimiento" onClose={vi.fn()}>
        <p>Formulario interior</p>
      </Modal>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Nuevo movimiento' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('Formulario interior')).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    rerender(
      <Modal isOpen={false} title="Nuevo movimiento" onClose={vi.fn()}>
        <p>Formulario interior</p>
      </Modal>,
    );
    expect(document.body.style.overflow).toBe('');
  });

  it('cierra al pulsar el botón Cerrar, la tecla Escape o hacer clic en el backdrop', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <Modal isOpen={true} title="Nueva cuenta" onClose={onClose}>
        <p>Campos</p>
      </Modal>,
    );

    await user.click(screen.getByRole('button', { name: /cerrar/i }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);

    // Clic dentro del contenido NO debe cerrar
    await user.click(screen.getByText('Campos'));
    expect(onClose).toHaveBeenCalledTimes(2);

    // Clic en el backdrop (el propio overlay dialog) SÍ cierra
    fireEvent.click(screen.getByRole('dialog', { name: 'Nueva cuenta' }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('impide cerrar por botón, Escape o backdrop mientras disableClose es true', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <Modal
        isOpen={true}
        title="Guardando"
        onClose={onClose}
        disableClose={true}
      >
        <p>En progreso</p>
      </Modal>,
    );

    const closeBtn = screen.getByRole('button', { name: /cerrar/i });
    expect(closeBtn).toBeDisabled();
    await user.click(closeBtn);
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByRole('dialog', { name: 'Guardando' }));

    expect(onClose).not.toHaveBeenCalled();
  });

  it('restaura el overflow previo del body al desmontar', () => {
    document.body.style.overflow = 'auto';
    const { unmount } = render(
      <Modal isOpen={true} title="Desmontaje" onClose={vi.fn()}>
        <p>Contenido</p>
      </Modal>,
    );
    expect(document.body.style.overflow).toBe('hidden');

    unmount();
    expect(document.body.style.overflow).toBe('auto');
  });
});
