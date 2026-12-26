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

  it('completa el flujo onboarding -> cuentas compartida/personal -> categorías -> cambio de usuario con aislamiento real', async () => {
    setNavigatorOnline(true);
    const user = userEvent.setup();

    render(<App servicesFactory={createTestServicesFactory(true)} />);

    // 1. Onboarding inicial con Ana
    await screen.findByRole('heading', { name: /configura tu hogar/i });
    await user.type(screen.getByLabelText(/nombre del hogar/i), 'Casa Ruiz');
    await user.type(screen.getByLabelText(/^clave maestra/i), 'clave-maestra-2026');
    await user.type(screen.getByLabelText(/confirmar clave maestra/i), 'clave-maestra-2026');
    await user.type(screen.getByLabelText(/tu nombre/i), 'Ana');
    await user.type(screen.getByLabelText(/^tu pin/i), '1234');
    await user.click(screen.getByRole('button', { name: /crear hogar/i }));

    // 2. Sesión iniciada con Ana en pestaña Cuentas
    expect(await screen.findByText(/sesión: ana/i)).toBeInTheDocument();

    // Crea cuenta compartida y cuenta personal de Ana
    await user.type(screen.getByLabelText(/nombre de la cuenta/i), 'Cuenta Casa');
    await user.selectOptions(screen.getByLabelText(/visibilidad/i), 'shared');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    expect(await screen.findByText('Cuenta Casa')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/nombre de la cuenta/i), 'Ahorro Secreto Ana');
    await user.selectOptions(screen.getByLabelText(/visibilidad/i), 'personal');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    expect(await screen.findByText('Ahorro Secreto Ana')).toBeInTheDocument();

    // 3. Pestaña Categorías: catálogo inicial cargado + añadir subcategoría en Casa
    await user.click(screen.getByRole('tab', { name: /categorías/i }));
    expect(await screen.findByText('Casa')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /añadir subcategoría a casa/i }));
    await user.type(screen.getByLabelText(/nueva subcategoría para casa/i), 'Calefacción');
    await user.click(screen.getByRole('button', { name: /guardar subcategoría/i }));
    expect(await screen.findByText('Calefacción')).toBeInTheDocument();

    // 4. Pestaña Hogar: añadir segundo miembro (Luis)
    await user.click(screen.getByRole('tab', { name: /hogar/i }));
    await user.type(screen.getByLabelText(/nombre del nuevo miembro/i), 'Luis');
    await user.type(screen.getByLabelText(/pin inicial/i), '5678');
    await user.click(screen.getByRole('button', { name: /añadir miembro/i }));
    expect(await screen.findByText('Luis')).toBeInTheDocument();

    // 5. Cambio rápido de usuario -> login como Luis con PIN
    await user.click(screen.getByRole('button', { name: /cambiar usuario/i }));
    expect(
      await screen.findByRole('heading', { name: /¿quién entra en casa ruiz\?/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /luis/i }));
    await user.type(screen.getByLabelText(/pin de luis/i), '5678');
    await user.click(screen.getByRole('button', { name: /entrar/i }));

    expect(await screen.findByText(/sesión: luis/i)).toBeInTheDocument();

    // 6. Luis ve Cuenta Casa pero NUNCA la cuenta personal de Ana
    expect(await screen.findByText('Cuenta Casa')).toBeInTheDocument();
    expect(screen.queryByText('Ahorro Secreto Ana')).not.toBeInTheDocument();

    // 7. Luis sí ve la subcategoría compartida "Calefacción" creada por Ana
    await user.click(screen.getByRole('tab', { name: /categorías/i }));
    expect(await screen.findByText('Calefacción')).toBeInTheDocument();
  });
});
