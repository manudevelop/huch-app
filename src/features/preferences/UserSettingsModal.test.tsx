import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { UserSettingsModal } from './UserSettingsModal';

describe('UserSettingsModal', () => {
  it('no renderiza contenido cuando isOpen es false', () => {
    render(
      <UserSettingsModal
        isOpen={false}
        userName="Ana"
        themePreference="system"
        onChangeTheme={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('muestra el título con el nombre del usuario, radiogroup de apariencia y permite cambiar tema', async () => {
    const user = userEvent.setup();
    const onChangeTheme = vi.fn();

    render(
      <UserSettingsModal
        isOpen
        userName="Ana"
        themePreference="system"
        onChangeTheme={onChangeTheme}
        onClose={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Ajustes de Ana' });
    const radioGroup = within(dialog).getByRole('radiogroup', {
      name: /apariencia/i,
    });

    const systemRadio = within(radioGroup).getByRole('radio', { name: /sistema/i });
    const lightRadio = within(radioGroup).getByRole('radio', { name: /claro/i });
    const darkRadio = within(radioGroup).getByRole('radio', { name: /oscuro/i });

    expect(systemRadio).toHaveAttribute('aria-checked', 'true');
    expect(lightRadio).toHaveAttribute('aria-checked', 'false');
    expect(darkRadio).toHaveAttribute('aria-checked', 'false');

    await user.click(darkRadio);
    expect(onChangeTheme).toHaveBeenCalledWith('dark');

    await user.click(lightRadio);
    expect(onChangeTheme).toHaveBeenCalledWith('light');
  });

  it('permite cerrar el modal mediante botón, tecla Escape y clic en el fondo', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <UserSettingsModal
        isOpen
        userName="Luis"
        themePreference="dark"
        onChangeTheme={vi.fn()}
        onClose={onClose}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
