import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HouseholdSetupForm } from './HouseholdSetupForm';

describe('HouseholdSetupForm', () => {
  it('muestra error de validación cuando faltan datos o la clave/PIN son inválidos', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(<HouseholdSetupForm onSubmit={onSubmit} />);

    await user.click(screen.getByRole('button', { name: /crear hogar/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/nombre del hogar/i);
    expect(onSubmit).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/nombre del hogar/i), 'Casa Ruiz');
    await user.type(screen.getByLabelText(/^clave maestra/i), '12345678');
    await user.type(screen.getByLabelText(/confirmar clave maestra/i), 'distinta');
    await user.type(screen.getByLabelText(/tu nombre/i), 'Ana');
    await user.type(screen.getByLabelText(/^tu pin/i), '1234');
    await user.click(screen.getByRole('button', { name: /crear hogar/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/no coinciden/i);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('envía los datos completos con moneda EUR por defecto cuando el formulario es válido', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(<HouseholdSetupForm onSubmit={onSubmit} />);

    expect(screen.getByLabelText(/moneda/i)).toHaveValue('EUR');

    await user.type(screen.getByLabelText(/nombre del hogar/i), 'Casa Ruiz');
    await user.type(screen.getByLabelText(/^clave maestra/i), 'clave-secreta-2026');
    await user.type(screen.getByLabelText(/confirmar clave maestra/i), 'clave-secreta-2026');
    await user.type(screen.getByLabelText(/tu nombre/i), 'Manolo');
    await user.type(screen.getByLabelText(/^tu pin/i), '2580');
    await user.click(screen.getByRole('button', { name: /crear hogar/i }));

    expect(onSubmit).toHaveBeenCalledWith({
      householdName: 'Casa Ruiz',
      currency: 'EUR',
      masterPassphrase: 'clave-secreta-2026',
      masterPassphraseConfirm: 'clave-secreta-2026',
      firstMemberName: 'Manolo',
      firstMemberPin: '2580',
    });
  });
});
