import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

function setNavigatorOnline(value: boolean) {
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(value);
}

describe('App', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renderiza el shell accesible con título de la aplicación y estado en línea', () => {
    setNavigatorOnline(true);

    render(<App />);

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: /hucha/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/en línea/i);
  });

  it('muestra estado sin conexión cuando arranca offline', () => {
    setNavigatorOnline(false);

    render(<App />);

    expect(screen.getByRole('status')).toHaveTextContent(/sin conexión/i);
  });

  it('actualiza el indicador de conectividad reactivamente al perder y recuperar la red', () => {
    setNavigatorOnline(true);

    render(<App />);
    expect(screen.getByRole('status')).toHaveTextContent(/en línea/i);

    act(() => {
      setNavigatorOnline(false);
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByRole('status')).toHaveTextContent(/sin conexión/i);

    act(() => {
      setNavigatorOnline(true);
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.getByRole('status')).toHaveTextContent(/en línea/i);
  });
});
