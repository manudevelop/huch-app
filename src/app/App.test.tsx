import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInMemorySqliteExecutor } from '../infrastructure/db/sqliteMemory';
import type { SqlExecutor } from '../infrastructure/db/types';
import { App } from './App';
import { createAppServices, type AppServices } from './appServices';

const FAST_CRYPTO = { masterKeyIterations: 1000, pinIterations: 1000 };

function setNavigatorOnline(value: boolean) {
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(value);
}

describe('App', () => {
  const openDbs: SqlExecutor[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    while (openDbs.length > 0) {
      const db = openDbs.pop();
      if (db) {
        await db.close();
      }
    }
  });

  function createTestServicesFactory(isPersistent = true): () => Promise<AppServices> {
    return async () => {
      const rawDb = await createInMemorySqliteExecutor();
      const db: SqlExecutor = {
        ...rawDb,
        isPersistent,
      };
      openDbs.push(db);
      return createAppServices(db, FAST_CRYPTO);
    };
  }

  it('renderiza el shell accesible con título de la aplicación y estado en línea', async () => {
    setNavigatorOnline(true);

    render(<App servicesFactory={createTestServicesFactory(true)} />);

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: /huchapp/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/en línea/i);

    expect(
      await screen.findByRole('heading', { name: /configura tu hogar/i }),
    ).toBeInTheDocument();
  });

  it('muestra estado sin conexión cuando arranca offline y avisa si no hay persistencia OPFS', async () => {
    setNavigatorOnline(false);

    render(<App servicesFactory={createTestServicesFactory(false)} />);

    expect(screen.getByRole('status')).toHaveTextContent(/sin conexión/i);
    expect(
      await screen.findByText(/sin persistencia en disco/i),
    ).toBeInTheDocument();
  });

  it('actualiza el indicador de conectividad reactivamente al perder y recuperar la red', async () => {
    setNavigatorOnline(true);

    render(<App servicesFactory={createTestServicesFactory(true)} />);
    await screen.findByRole('heading', { name: /configura tu hogar/i });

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

  it('completa el flujo onboarding -> añadir miembro -> cambio rápido de usuario -> login por PIN', async () => {
    setNavigatorOnline(true);
    const user = userEvent.setup();

    render(<App servicesFactory={createTestServicesFactory(true)} />);

    // 1. Onboarding inicial
    await screen.findByRole('heading', { name: /configura tu hogar/i });
    await user.type(screen.getByLabelText(/nombre del hogar/i), 'Casa Ruiz');
    await user.type(screen.getByLabelText(/^clave maestra/i), 'clave-maestra-2026');
    await user.type(screen.getByLabelText(/confirmar clave maestra/i), 'clave-maestra-2026');
    await user.type(screen.getByLabelText(/tu nombre/i), 'Ana');
    await user.type(screen.getByLabelText(/^tu pin/i), '1234');
    await user.click(screen.getByRole('button', { name: /crear hogar/i }));

    // 2. Sesión iniciada automáticamente con Ana
    expect(await screen.findByText(/sesión: ana/i)).toBeInTheDocument();

    // 3. Añadir segundo miembro (Luis)
    await user.type(screen.getByLabelText(/nombre del nuevo miembro/i), 'Luis');
    await user.type(screen.getByLabelText(/pin inicial/i), '5678');
    await user.click(screen.getByRole('button', { name: /añadir miembro/i }));
    expect(await screen.findByText('Luis')).toBeInTheDocument();

    // 4. Cambio rápido de usuario -> pantalla de PIN
    await user.click(screen.getByRole('button', { name: /cambiar usuario/i }));
    expect(
      await screen.findByRole('heading', { name: /¿quién entra en casa ruiz\?/i }),
    ).toBeInTheDocument();

    // 5. Iniciar sesión como Luis con su PIN
    await user.click(screen.getByRole('button', { name: /luis/i }));
    await user.type(screen.getByLabelText(/pin de luis/i), '5678');
    await user.click(screen.getByRole('button', { name: /entrar/i }));

    expect(await screen.findByText(/sesión: luis/i)).toBeInTheDocument();
  });
});
