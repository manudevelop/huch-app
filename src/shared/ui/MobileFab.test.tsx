import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MobileFab } from './MobileFab';

describe('MobileFab', () => {
  it('renderiza botón flotante solo móvil con aria-label y dispara onClick', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(<MobileFab label="Añadir movimiento" onClick={onClick} />);

    const button = screen.getByRole('button', { name: 'Añadir movimiento' });
    expect(button).toHaveClass('sm:hidden');
    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
