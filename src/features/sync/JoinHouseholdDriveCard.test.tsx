import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { JoinHouseholdDriveCard } from './JoinHouseholdDriveCard';

describe('JoinHouseholdDriveCard', () => {
  it('guía la conexión OAuth, vinculación de carpeta compartida e hidratación con clave maestra', async () => {
    const user = userEvent.setup();
    const onStartConnect = vi.fn().mockResolvedValue(undefined);
    const onJoinHousehold = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <JoinHouseholdDriveCard
        state={{
          status: 'disconnected',
          isOAuthConfigured: true,
          folderId: null,
          folderName: null,
          autoSyncOnOnline: true,
          lastSyncedAt: null,
        }}
        onStartConnect={onStartConnect}
        onJoinHousehold={onJoinHousehold}
      />,
    );

    await user.click(screen.getByRole('button', { name: /conectar google drive/i }));
    expect(onStartConnect).toHaveBeenCalledTimes(1);

    rerender(
      <JoinHouseholdDriveCard
        state={{
          status: 'oauth_connected_no_folder',
          isOAuthConfigured: true,
          folderId: null,
          folderName: null,
          autoSyncOnOnline: true,
          lastSyncedAt: null,
        }}
        onStartConnect={onStartConnect}
        onJoinHousehold={onJoinHousehold}
      />,
    );

    await user.type(
      screen.getByLabelText(/enlace o id de carpeta compartida/i),
      '1FolderHousehold',
    );
    await user.type(screen.getByLabelText(/clave maestra del hogar/i), 'mi-clave-2027');
    await user.click(
      screen.getByRole('button', { name: /descargar y unir dispositivo/i }),
    );

    expect(onJoinHousehold).toHaveBeenCalledWith('1FolderHousehold', 'mi-clave-2027');
  });
});
