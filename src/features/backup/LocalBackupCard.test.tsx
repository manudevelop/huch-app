import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MasterKeyLockedError } from '../receipts/receiptService';
import { LocalBackupCard } from './LocalBackupCard';

describe('LocalBackupCard', () => {
  it('descarga una copia de seguridad y permite desbloquear la clave maestra inline si está bloqueada', async () => {
    const user = userEvent.setup();
    const onDownloadBackup = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new MasterKeyLockedError())
      .mockResolvedValue(undefined);
    const onUnlockMasterKey = vi
      .fn<(p: string) => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    render(
      <LocalBackupCard
        householdName="Casa Ruiz"
        masterKeyUnlocked={true}
        onDownloadBackup={onDownloadBackup}
        onUnlockMasterKey={onUnlockMasterKey}
        onRestoreBackup={vi.fn()}
      />,
    );

    await user.click(
      screen.getByRole('button', { name: /descargar copia de seguridad/i }),
    );
    expect(
      await screen.findByLabelText(/clave maestra del hogar/i),
    ).toBeInTheDocument();

    // Clave errónea muestra alerta
    await user.type(screen.getByLabelText(/clave maestra del hogar/i), 'mala');
    await user.click(
      screen.getByRole('button', { name: /desbloquear y descargar/i }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(/no es correcta/i);

    // Clave correcta desbloquea y descarga
    const input = screen.getByLabelText(/clave maestra del hogar/i);
    await user.clear(input);
    await user.type(input, 'clave-buena');
    await user.click(
      screen.getByRole('button', { name: /desbloquear y descargar/i }),
    );

    expect(onUnlockMasterKey).toHaveBeenLastCalledWith('clave-buena');
    expect(onDownloadBackup).toHaveBeenCalledTimes(2);
    expect(
      await screen.findByText(/copia de seguridad descargada/i),
    ).toBeInTheDocument();
  });

  it('abre modal de restauración con aviso de reemplazo, opción de respaldar antes y envío de archivo + clave', async () => {
    const user = userEvent.setup();
    const onDownloadBackup = vi.fn().mockResolvedValue(undefined);
    const onRestoreBackup = vi.fn().mockResolvedValue(undefined);

    render(
      <LocalBackupCard
        householdName="Casa Ruiz"
        masterKeyUnlocked={true}
        onDownloadBackup={onDownloadBackup}
        onUnlockMasterKey={vi.fn().mockResolvedValue(true)}
        onRestoreBackup={onRestoreBackup}
      />,
    );

    await user.click(
      screen.getByRole('button', { name: /restaurar copia de seguridad/i }),
    );

    const dialog = screen.getByRole('dialog', {
      name: /restaurar copia de seguridad/i,
    });
    expect(dialog).toHaveTextContent(/reemplazar/i);
    expect(dialog).toHaveTextContent(/casa ruiz/i);

    // Respaldar primero mantiene el modal abierto
    await user.click(
      within(dialog).getByRole('button', {
        name: /descargar copia del hogar actual/i,
      }),
    );
    expect(onDownloadBackup).toHaveBeenCalledTimes(1);
    expect(
      await within(dialog).findByText(/copia del hogar actual descargada/i),
    ).toBeInTheDocument();

    // Seleccionar archivo + clave maestra y confirmar
    const backupFile = new File(['{}'], 'huchapp-backup-2027-01-01.huchbackup', {
      type: 'application/json',
    });
    await user.upload(
      within(dialog).getByLabelText(/archivo de copia de seguridad/i),
      backupFile,
    );
    await user.type(
      within(dialog).getByLabelText(/clave maestra de la copia/i),
      'clave-copia-2027',
    );
    await user.click(
      within(dialog).getByRole('button', { name: /reemplazar hogar y restaurar/i }),
    );

    expect(onRestoreBackup).toHaveBeenCalledWith(backupFile, 'clave-copia-2027');
  });
});
