import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ImportBackupCard } from './ImportBackupCard';

describe('ImportBackupCard (onboarding sin hogar)', () => {
  it('valida fichero y clave maestra y ejecuta onImportBackup al enviar datos válidos', async () => {
    const user = userEvent.setup();
    const onImportBackup = vi.fn().mockResolvedValue(undefined);

    render(<ImportBackupCard onImportBackup={onImportBackup} />);

    // Sin archivo muestra error
    await user.click(screen.getByRole('button', { name: /importar y restaurar/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/archivo/i);
    expect(onImportBackup).not.toHaveBeenCalled();

    // Con archivo pero sin clave muestra error
    const file = new File(['{}'], 'huchapp-backup-2027-01-01.huchbackup', {
      type: 'application/json',
    });
    await user.upload(
      screen.getByLabelText(/archivo de copia de seguridad/i),
      file,
    );
    await user.click(screen.getByRole('button', { name: /importar y restaurar/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/clave maestra/i);

    // Con archivo y clave invoca callback
    await user.type(
      screen.getByLabelText(/clave maestra de la copia/i),
      'clave-copia-inicial',
    );
    await user.click(screen.getByRole('button', { name: /importar y restaurar/i }));

    expect(onImportBackup).toHaveBeenCalledWith(file, 'clave-copia-inicial');
  });

  it('muestra el error devuelto si la restauración falla', async () => {
    const user = userEvent.setup();
    const onImportBackup = vi
      .fn()
      .mockRejectedValue(new Error('La clave maestra introducida no coincide.'));

    render(<ImportBackupCard onImportBackup={onImportBackup} />);

    const file = new File(['{}'], 'backup.huchbackup', { type: 'application/json' });
    await user.upload(
      screen.getByLabelText(/archivo de copia de seguridad/i),
      file,
    );
    await user.type(screen.getByLabelText(/clave maestra de la copia/i), 'mala');
    await user.click(screen.getByRole('button', { name: /importar y restaurar/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /clave maestra introducida no coincide/i,
    );
  });
});
