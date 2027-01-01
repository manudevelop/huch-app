import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { DriveConnectionState } from './cloudSyncController';
import { createMemoryDriveConnectWarningStore } from './driveConnectWarningStore';
import { DriveSyncCard } from './DriveSyncCard';

describe('DriveSyncCard', () => {
  it('muestra botón Conectar Google Drive cuando está desconectado y aviso si falta VITE_GOOGLE_CLIENT_ID', async () => {
    const user = userEvent.setup();
    const onStartConnect = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <DriveSyncCard
        householdName="Casa Ruiz"
        state={{
          status: 'disconnected',
          isOAuthConfigured: false,
          folderId: null,
          folderName: null,
          autoSyncOnOnline: true,
          lastSyncedAt: null,
        }}
        openConflictsCount={0}
        onStartConnect={onStartConnect}
        onCreateFolder={vi.fn()}
        onLinkFolder={vi.fn()}
        onSyncNow={vi.fn()}
        onToggleAutoSync={vi.fn()}
        onDisconnect={vi.fn()}
      />,
    );

    expect(screen.getByText(/VITE_GOOGLE_CLIENT_ID/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /conectar google drive/i }),
    ).toBeDisabled();

    rerender(
      <DriveSyncCard
        householdName="Casa Ruiz"
        state={{
          status: 'disconnected',
          isOAuthConfigured: true,
          folderId: null,
          folderName: null,
          autoSyncOnOnline: true,
          lastSyncedAt: null,
        }}
        openConflictsCount={0}
        warningStore={createMemoryDriveConnectWarningStore(true)}
        onStartConnect={onStartConnect}
        onCreateFolder={vi.fn()}
        onLinkFolder={vi.fn()}
        onSyncNow={vi.fn()}
        onToggleAutoSync={vi.fn()}
        onDisconnect={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /conectar google drive/i }));
    expect(onStartConnect).toHaveBeenCalledTimes(1);
  });

  it('muestra aviso preventivo con descarga de copia y casilla No volver a mostrar en modo persistente', async () => {
    const user = userEvent.setup();
    const onStartConnect = vi.fn().mockResolvedValue(undefined);
    const onDownloadBackup = vi.fn().mockResolvedValue(undefined);
    const warningStore = createMemoryDriveConnectWarningStore(false);

    render(
      <DriveSyncCard
        householdName="Casa Ruiz"
        isPersistent={true}
        warningStore={warningStore}
        state={{
          status: 'disconnected',
          isOAuthConfigured: true,
          folderId: null,
          folderName: null,
          autoSyncOnOnline: true,
          lastSyncedAt: null,
        }}
        openConflictsCount={0}
        onStartConnect={onStartConnect}
        onDownloadBackup={onDownloadBackup}
        onCreateFolder={vi.fn()}
        onLinkFolder={vi.fn()}
        onSyncNow={vi.fn()}
        onToggleAutoSync={vi.fn()}
        onDisconnect={vi.fn()}
      />,
    );

    // 1. Al pulsar Conectar abre el modal preventivo (aún no llama a onStartConnect)
    await user.click(screen.getByRole('button', { name: /conectar google drive/i }));
    expect(onStartConnect).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/copia de seguridad/i);

    // 2. Permite descargar copia directamente dentro del modal
    await user.click(
      within(dialog).getByRole('button', { name: /descargar copia de seguridad/i }),
    );
    expect(onDownloadBackup).toHaveBeenCalledTimes(1);
    expect(await within(dialog).findByText(/copia de seguridad descargada/i)).toBeInTheDocument();

    // 3. Marcar "No volver a mostrar" y continuar
    await user.click(
      within(dialog).getByLabelText(/no volver a mostrar este aviso preventivo/i),
    );
    await user.click(
      within(dialog).getByRole('button', { name: /continuar con google drive/i }),
    );
    expect(onStartConnect).toHaveBeenCalledTimes(1);
    expect(warningStore.isDismissed()).toBe(true);

    // 4. En un segundo intento, ya no muestra el aviso y conecta directamente
    await user.click(screen.getByRole('button', { name: /conectar google drive/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onStartConnect).toHaveBeenCalledTimes(2);
  });

  it('muestra aviso obligatorio NO silenciable cuando la app opera en modo sin persistencia (:memory:)', async () => {
    const user = userEvent.setup();
    const onStartConnect = vi.fn().mockResolvedValue(undefined);
    const onDownloadBackup = vi.fn().mockResolvedValue(undefined);
    // Aunque el usuario ya hubiera silenciado el aviso preventivo antes:
    const warningStore = createMemoryDriveConnectWarningStore(true);

    render(
      <DriveSyncCard
        householdName="Casa Ruiz"
        isPersistent={false}
        warningStore={warningStore}
        state={{
          status: 'disconnected',
          isOAuthConfigured: true,
          folderId: null,
          folderName: null,
          autoSyncOnOnline: true,
          lastSyncedAt: null,
        }}
        openConflictsCount={0}
        onStartConnect={onStartConnect}
        onDownloadBackup={onDownloadBackup}
        onCreateFolder={vi.fn()}
        onLinkFolder={vi.fn()}
        onSyncNow={vi.fn()}
        onToggleAutoSync={vi.fn()}
        onDisconnect={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /conectar google drive/i }));
    expect(onStartConnect).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/sin persistencia|memoria|perderán/i);
    // No permite marcar "No volver a mostrar" en modo sin persistencia
    expect(
      within(dialog).queryByLabelText(/no volver a mostrar/i),
    ).not.toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', { name: /descargar copia de seguridad/i }),
    );
    expect(onDownloadBackup).toHaveBeenCalledTimes(1);

    await user.click(
      within(dialog).getByRole('button', { name: /continuar con google drive/i }),
    );
    expect(onStartConnect).toHaveBeenCalledTimes(1);
  });

  it('permite crear carpeta nueva o vincular carpeta compartida cuando OAuth está conectado sin carpeta', async () => {
    const user = userEvent.setup();
    const onCreateFolder = vi.fn().mockResolvedValue(undefined);
    const onLinkFolder = vi.fn();

    render(
      <DriveSyncCard
        householdName="Casa Ruiz"
        state={{
          status: 'oauth_connected_no_folder',
          isOAuthConfigured: true,
          folderId: null,
          folderName: null,
          autoSyncOnOnline: true,
          lastSyncedAt: null,
        }}
        openConflictsCount={0}
        onStartConnect={vi.fn()}
        onCreateFolder={onCreateFolder}
        onLinkFolder={onLinkFolder}
        onSyncNow={vi.fn()}
        onToggleAutoSync={vi.fn()}
        onDisconnect={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /crear carpeta del hogar/i }));
    expect(onCreateFolder).toHaveBeenCalledWith('HuchApp - Casa Ruiz');

    await user.type(
      screen.getByLabelText(/enlace o id de carpeta compartida/i),
      'https://drive.google.com/drive/folders/1SharedFolder',
    );
    await user.click(screen.getByRole('button', { name: /vincular carpeta/i }));
    expect(onLinkFolder).toHaveBeenCalledWith(
      'https://drive.google.com/drive/folders/1SharedFolder',
    );
  });

  it('permite sincronizar ahora, alternar autosync y desconectar cuando está conectado', async () => {
    const user = userEvent.setup();
    const onSyncNow = vi.fn().mockResolvedValue({
      pulledDeltas: 1,
      appliedOps: 2,
      pushedOps: 1,
      uploadedReceipts: 0,
      snapshotWritten: false,
      newConflicts: 0,
      openConflicts: 0,
    });
    const onToggleAutoSync = vi.fn();
    const onDisconnect = vi.fn();

    const connected: DriveConnectionState = {
      status: 'connected',
      isOAuthConfigured: true,
      folderId: '1SharedFolder',
      folderName: 'HuchApp - Casa Ruiz',
      autoSyncOnOnline: true,
      lastSyncedAt: '2026-12-27T12:00:00Z',
    };

    render(
      <DriveSyncCard
        householdName="Casa Ruiz"
        state={connected}
        openConflictsCount={0}
        onStartConnect={vi.fn()}
        onCreateFolder={vi.fn()}
        onLinkFolder={vi.fn()}
        onSyncNow={onSyncNow}
        onToggleAutoSync={onToggleAutoSync}
        onDisconnect={onDisconnect}
      />,
    );

    expect(screen.getByText(/1SharedFolder/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /sincronizar ahora/i }));
    expect(onSyncNow).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/sincronización completada/i)).toBeInTheDocument();

    await user.click(screen.getByLabelText(/sincronizar automáticamente al recuperar conexión/i));
    expect(onToggleAutoSync).toHaveBeenCalledWith(false);

    await user.click(screen.getByRole('button', { name: /desconectar google drive/i }));
    expect(onDisconnect).toHaveBeenCalledTimes(1);
  });

  it('muestra enlaces accesibles a Política de privacidad y Condiciones del servicio junto al flujo de conexión', () => {
    render(
      <DriveSyncCard
        householdName="Casa Ruiz"
        state={{
          status: 'disconnected',
          isOAuthConfigured: true,
          folderId: null,
          folderName: null,
          autoSyncOnOnline: true,
          lastSyncedAt: null,
        }}
        openConflictsCount={0}
        onStartConnect={vi.fn()}
        onCreateFolder={vi.fn()}
        onLinkFolder={vi.fn()}
        onSyncNow={vi.fn()}
        onToggleAutoSync={vi.fn()}
        onDisconnect={vi.fn()}
      />,
    );

    const privacyLink = screen.getByRole('link', { name: /política de privacidad/i });
    const termsLink = screen.getByRole('link', { name: /condiciones del servicio/i });

    expect(privacyLink).toHaveAttribute('href', '/privacidad/');
    expect(privacyLink).toHaveAttribute('target', '_blank');
    expect(privacyLink).toHaveAttribute('rel', 'noopener noreferrer');

    expect(termsLink).toHaveAttribute('href', '/condiciones/');
    expect(termsLink).toHaveAttribute('target', '_blank');
    expect(termsLink).toHaveAttribute('rel', 'noopener noreferrer');
  });
});
