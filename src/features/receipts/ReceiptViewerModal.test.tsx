import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DecryptedReceipt } from './receiptService';
import { ReceiptViewerModal } from './ReceiptViewerModal';

function makeDecryptedReceipt(id = 'rec-1'): DecryptedReceipt {
  return {
    metadata: {
      id,
      householdId: 'hh-1',
      transactionId: 'tx-1',
      mimeType: 'image/webp',
      byteSize: 24_576,
      encryptedByteSize: 24_605,
      width: 1200,
      height: 900,
      sha256: 'a'.repeat(64),
      localStatus: 'local_only',
      revision: 1,
      createdAt: '2026-12-27T10:00:00Z',
      updatedAt: '2026-12-27T10:00:00Z',
    },
    bytes: new Uint8Array(new ArrayBuffer(8)),
  };
}

describe('ReceiptViewerModal', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('descifra y muestra la imagen del ticket, ofrece reemplazo/borrado si canMutate=true y revoca Object URL al desmontar', async () => {
    const createUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:huchapp-ticket-1');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const user = userEvent.setup();
    const onLoadReceipt = vi.fn().mockResolvedValue(makeDecryptedReceipt('rec-1'));
    const onReplaceReceipt = vi.fn().mockResolvedValue(undefined);
    const onDeleteReceipt = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    const { unmount } = render(
      <ReceiptViewerModal
        receiptId="rec-1"
        transactionTitle="Compra semanal"
        canMutate={true}
        onLoadReceipt={onLoadReceipt}
        onReplaceReceipt={onReplaceReceipt}
        onDeleteReceipt={onDeleteReceipt}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    const img = await screen.findByRole('img', { name: /ticket de compra semanal/i });
    expect(img).toHaveAttribute('src', 'blob:huchapp-ticket-1');
    expect(screen.getByText(/24,0 KB|24\.0 KB/i)).toBeInTheDocument();
    expect(screen.getByText(/1200 × 900/)).toBeInTheDocument();
    expect(createUrlSpy).toHaveBeenCalledTimes(1);

    // Reemplazo de ticket desde archivo
    const newFile = new File([new Uint8Array([1, 2, 3])], 'nuevo.jpg', {
      type: 'image/jpeg',
    });
    const replaceInput = screen.getByLabelText(/cambiar imagen/i);
    await user.upload(replaceInput, newFile);
    expect(onReplaceReceipt).toHaveBeenCalledWith(newFile);

    // Eliminación de ticket requiere confirmación: primero cancelamos -> visor sigue abierto
    await user.click(screen.getByRole('button', { name: /eliminar ticket/i }));
    expect(onDeleteReceipt).not.toHaveBeenCalled();

    const confirmDialog = screen.getByRole('alertdialog', { name: /eliminar ticket/i });
    expect(confirmDialog).toHaveTextContent(/compra semanal/i);
    expect(confirmDialog).toHaveTextContent(/movimiento se conserva/i);
    await user.click(within(confirmDialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(onDeleteReceipt).not.toHaveBeenCalled();

    // Reabrimos confirmación y confirmamos -> ejecuta onDeleteReceipt
    await user.click(screen.getByRole('button', { name: /eliminar ticket/i }));
    const confirmDialog2 = screen.getByRole('alertdialog', { name: /eliminar ticket/i });
    await user.click(
      within(confirmDialog2).getByRole('button', { name: /eliminar ticket/i }),
    );
    expect(onDeleteReceipt).toHaveBeenCalledWith('rec-1');

    // Al desmontar se revoca la Object URL para evitar fugas de memoria
    unmount();
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:huchapp-ticket-1');
  });

  it('mantiene abierto el diálogo de confirmación mostrando el error si falla onDeleteReceipt', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:huchapp-ticket-err');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const user = userEvent.setup();
    const onDeleteReceipt = vi
      .fn()
      .mockRejectedValue(new Error('Fallo al borrar el ticket cifrado.'));

    render(
      <ReceiptViewerModal
        receiptId="rec-err"
        transactionTitle="Farmacia"
        canMutate={true}
        onLoadReceipt={vi.fn().mockResolvedValue(makeDecryptedReceipt('rec-err'))}
        onDeleteReceipt={onDeleteReceipt}
        onClose={vi.fn()}
      />,
    );

    await screen.findByRole('img', { name: /ticket de farmacia/i });
    await user.click(screen.getByRole('button', { name: /eliminar ticket/i }));
    const confirmDialog = screen.getByRole('alertdialog', { name: /eliminar ticket/i });
    await user.click(
      within(confirmDialog).getByRole('button', { name: /eliminar ticket/i }),
    );

    expect(await within(confirmDialog).findByRole('alert')).toHaveTextContent(
      /fallo al borrar el ticket cifrado/i,
    );
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('oculta los controles de reemplazo y eliminación cuando canMutate=false (transferencia mixta ajena)', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:huchapp-ticket-ro');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    render(
      <ReceiptViewerModal
        receiptId="rec-ro"
        transactionTitle="Aporte mensual"
        canMutate={false}
        onLoadReceipt={vi.fn().mockResolvedValue(makeDecryptedReceipt('rec-ro'))}
        onReplaceReceipt={vi.fn()}
        onDeleteReceipt={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    await screen.findByRole('img', { name: /ticket de aporte mensual/i });
    expect(screen.queryByRole('button', { name: /eliminar ticket/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/cambiar imagen/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/tomar foto/i)).not.toBeInTheDocument();
  });

  it('muestra un mensaje de alerta si falla el descifrado o falta el blob local', async () => {
    render(
      <ReceiptViewerModal
        receiptId="rec-missing"
        transactionTitle="Farmacia"
        canMutate={true}
        onLoadReceipt={vi
          .fn()
          .mockRejectedValue(new Error('La imagen cifrada no está disponible localmente.'))}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/no está disponible localmente/i);
    });
  });
});
