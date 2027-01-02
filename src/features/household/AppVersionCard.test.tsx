import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AppVersionCard } from './AppVersionCard';

describe('AppVersionCard', () => {
  it('muestra la versión actual de HuchApp y el enlace al historial de cambios en nueva pestaña', () => {
    render(<AppVersionCard version="0.3.2" changelogUrl="/changelog/" />);

    expect(
      screen.getByRole('heading', { name: /acerca de huchapp/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('v0.3.2')).toBeInTheDocument();

    const changelogLink = screen.getByRole('link', {
      name: /ver historial de cambios/i,
    });
    expect(changelogLink).toHaveAttribute('href', '/changelog/');
    expect(changelogLink).toHaveAttribute('target', '_blank');
    expect(changelogLink).toHaveAttribute('rel', 'noopener noreferrer');
  });
});
