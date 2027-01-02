import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blobToUint8Array } from '../features/receipts/imageCompressor';
import { createMemoryKeyVault } from '../infrastructure/crypto/keyVault';
import { OpfsLockedError } from '../infrastructure/db/opfsInit';
import { createInMemorySqliteExecutor } from '../infrastructure/db/sqliteMemory';
import type { SqlExecutor } from '../infrastructure/db/types';
import { createMemoryDriveSessionStore } from '../features/sync/driveSessionStore';
import { createMemoryReceiptBlobStore } from '../infrastructure/storage/receiptBlobStore';
import { createMemoryStorageProvider } from '../infrastructure/storage/storageProvider';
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
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = '';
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
      return createAppServices(db, {
        cryptoConfig: FAST_CRYPTO,
        keyVault: createMemoryKeyVault(),
        blobStore: createMemoryReceiptBlobStore(),
        compressor: {
          async compress(file) {
            return {
              bytes: await blobToUint8Array(file),
              mimeType: 'image/webp',
              width: 800,
              height: 600,
            };
          },
        },
      });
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

  it('completa el flujo onboarding -> cuentas -> gastos/transferencias -> cambio de usuario con privacidad y filtro jerárquico', async () => {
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

    // 2. Sesión iniciada con Ana (pestaña Movimientos activa por defecto)
    expect(await screen.findByText(/sesión: ana/i)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /movimientos/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // 3. Pestaña Cuentas: crear Cuenta Casa (1000 EUR) y Ahorro Secreto Ana (800 EUR)
    await user.click(screen.getByRole('tab', { name: /cuentas/i }));
    await user.click(screen.getByRole('button', { name: /\+ nueva cuenta/i }));
    await user.type(screen.getByLabelText(/nombre de la cuenta/i), 'Cuenta Casa');
    await user.selectOptions(screen.getByLabelText(/visibilidad/i), 'shared');
    const balInput1 = screen.getByLabelText(/saldo inicial/i);
    await user.clear(balInput1);
    await user.type(balInput1, '1000');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    expect(await screen.findByText('Cuenta Casa')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /\+ nueva cuenta/i }));
    await user.type(screen.getByLabelText(/nombre de la cuenta/i), 'Ahorro Secreto Ana');
    await user.selectOptions(screen.getByLabelText(/visibilidad/i), 'personal');
    const balInput2 = screen.getByLabelText(/saldo inicial/i);
    await user.clear(balInput2);
    await user.type(balInput2, '800');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    expect(await screen.findByText('Ahorro Secreto Ana')).toBeInTheDocument();

    // 4. Pestaña Movimientos: Ana registra gasto en Cuenta Casa (50 EUR en Electricidad),
    // gasto personal en Ahorro Secreto Ana (20 EUR), y transferencia personal -> compartida (200 EUR)
    await user.click(screen.getByRole('tab', { name: /movimientos/i }));
    await user.click(screen.getByRole('button', { name: /\+ añadir movimiento/i }));
    await user.type(screen.getByLabelText(/^importe/i), '50');
    const catSelect = screen.getByLabelText(/^categoría$/i);
    const luzOption = Array.from(catSelect.querySelectorAll('option')).find((opt) =>
      opt.textContent?.includes('Electricidad'),
    )!;
    await user.selectOptions(catSelect, luzOption.value);
    await user.type(screen.getByLabelText(/descripción/i), 'Recibo luz');
    await user.click(screen.getByRole('button', { name: /registrar movimiento/i }));
    expect(await screen.findByText('Recibo luz')).toBeInTheDocument();

    // Gasto personal secreto de Ana
    await user.click(screen.getByRole('button', { name: /\+ añadir movimiento/i }));
    const accSelect = screen.getByLabelText(/^cuenta$/i);
    const personalAccOption = Array.from(accSelect.querySelectorAll('option')).find((opt) =>
      opt.textContent === 'Ahorro Secreto Ana',
    )!;
    const sharedAccOption = Array.from(accSelect.querySelectorAll('option')).find((opt) =>
      opt.textContent === 'Cuenta Casa',
    )!;
    await user.type(screen.getByLabelText(/^importe/i), '20');
    await user.selectOptions(accSelect, personalAccOption.value);
    await user.type(screen.getByLabelText(/descripción/i), 'Capricho privado');
    await user.click(screen.getByRole('button', { name: /registrar movimiento/i }));
    expect(await screen.findByText('Capricho privado')).toBeInTheDocument();

    // Transferencia 200 EUR desde Ahorro Secreto Ana -> Cuenta Casa
    await user.click(screen.getByRole('button', { name: /\+ añadir movimiento/i }));
    await user.selectOptions(screen.getByLabelText(/tipo de movimiento/i), 'transfer');
    await user.type(screen.getByLabelText(/^importe/i), '200');
    await user.selectOptions(screen.getByLabelText(/cuenta origen/i), personalAccOption.value);
    await user.selectOptions(screen.getByLabelText(/cuenta destino/i), sharedAccOption.value);
    await user.type(screen.getByLabelText(/descripción/i), 'Aporte de Ana');
    await user.click(screen.getByRole('button', { name: /registrar movimiento/i }));
    expect(await screen.findByText('Aporte de Ana')).toBeInTheDocument();

    // 5. Pestaña Hogar: añadir segundo miembro (Luis)
    await user.click(screen.getByRole('tab', { name: /hogar/i }));
    await user.click(screen.getByRole('button', { name: /\+ añadir conviviente/i }));
    await user.type(screen.getByLabelText(/nombre del nuevo miembro/i), 'Luis');
    await user.type(screen.getByLabelText(/pin inicial/i), '5678');
    await user.click(screen.getByRole('button', { name: /añadir miembro/i }));
    expect(await screen.findByText('Luis')).toBeInTheDocument();

    // 6. Cambio rápido de usuario -> login como Luis con PIN
    await user.click(screen.getByRole('button', { name: /cambiar usuario/i }));
    await user.click(await screen.findByRole('button', { name: /luis/i }));
    await user.type(screen.getByLabelText(/pin de luis/i), '5678');
    await user.click(screen.getByRole('button', { name: /entrar/i }));

    expect(await screen.findByText(/sesión: luis/i)).toBeInTheDocument();

    // 7. Luis ve saldo actualizado de Cuenta Casa (1000 - 50 + 200 = 1150,00 EUR)
    expect(await screen.findByText(/1\.?150,00/)).toBeInTheDocument();
    // Luis ve Recibo luz y Aporte de Ana con origen enmascarado, pero NUNCA la cuenta personal ni el gasto personal de Ana
    expect(screen.getByText('Recibo luz')).toBeInTheDocument();
    expect(screen.getByText('Aporte de Ana')).toBeInTheDocument();
    expect(screen.getByText(/cuenta personal \(privada\)/i)).toBeInTheDocument();
    expect(screen.queryByText('Ahorro Secreto Ana')).not.toBeInTheDocument();
    expect(screen.queryByText('Capricho privado')).not.toBeInTheDocument();

    // 8. Filtrar por categoría padre "Casa" devuelve "Recibo luz" (hija Electricidad) y oculta la transferencia
    const filterCatSelect = screen.getByLabelText(/filtrar por categoría/i);
    const casaParentOption = Array.from(filterCatSelect.querySelectorAll('option')).find(
      (opt) => opt.textContent === 'Casa (general)',
    )!;
    await user.selectOptions(filterCatSelect, casaParentOption.value);
    expect(await screen.findByText('Recibo luz')).toBeInTheDocument();
    expect(screen.queryByText('Aporte de Ana')).not.toBeInTheDocument();
  }, 15_000);

  it('adjunta un ticket cifrado a un movimiento, lo visualiza descifrado y permite desbloquear clave maestra tras limpiar KeyVault', async () => {
    setNavigatorOnline(true);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ticket-app-e2e');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const keyVault = createMemoryKeyVault();
    const blobStore = createMemoryReceiptBlobStore();
    const user = userEvent.setup();

    render(
      <App
        servicesFactory={async () => {
          const rawDb = await createInMemorySqliteExecutor();
          const db: SqlExecutor = { ...rawDb, isPersistent: true };
          openDbs.push(db);
          return createAppServices(db, {
            cryptoConfig: FAST_CRYPTO,
            keyVault,
            blobStore,
            compressor: {
              async compress(file) {
                return {
                  bytes: await blobToUint8Array(file),
                  mimeType: 'image/webp',
                  width: 640,
                  height: 480,
                };
              },
            },
          });
        }}
      />,
    );

    // 1. Configurar hogar y crear cuenta compartida
    await screen.findByRole('heading', { name: /configura tu hogar/i });
    await user.type(screen.getByLabelText(/nombre del hogar/i), 'Casa Ticket');
    await user.type(screen.getByLabelText(/^clave maestra/i), 'clave-ticket-2026');
    await user.type(screen.getByLabelText(/confirmar clave maestra/i), 'clave-ticket-2026');
    await user.type(screen.getByLabelText(/tu nombre/i), 'Ana');
    await user.type(screen.getByLabelText(/^tu pin/i), '1234');
    await user.click(screen.getByRole('button', { name: /crear hogar/i }));

    await screen.findByText(/sesión: ana/i);
    await user.click(screen.getByRole('tab', { name: /cuentas/i }));
    await user.click(screen.getByRole('button', { name: /\+ nueva cuenta/i }));
    await user.type(screen.getByLabelText(/nombre de la cuenta/i), 'Cuenta Casa');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    await screen.findByText('Cuenta Casa');

    // 2. Registrar movimiento con ticket adjunto
    await user.click(screen.getByRole('tab', { name: /movimientos/i }));
    await user.click(screen.getByRole('button', { name: /\+ añadir movimiento/i }));
    const fileInput = screen.getByLabelText(/elegir imagen del ticket/i);
    const ticketFile = new File([new Uint8Array([10, 20, 30, 40])], 'super.jpg', {
      type: 'image/jpeg',
    });
    await user.upload(fileInput, ticketFile);
    await user.type(screen.getByLabelText(/^importe/i), '42,50');
    await user.type(screen.getByLabelText(/descripción/i), 'Ticket super');
    await user.click(screen.getByRole('button', { name: /registrar movimiento/i }));

    // 3. Ver ticket descifrado en el visor modal
    const viewBtn = await screen.findByRole('button', {
      name: /ver ticket de ticket super/i,
    });
    await user.click(viewBtn);
    const img = await screen.findByRole('img', { name: /ticket de ticket super/i });
    expect(img).toHaveAttribute('src', 'blob:ticket-app-e2e');
    await user.click(screen.getByRole('button', { name: /cerrar/i }));

    // 4. Simular dispositivo sin clave en KeyVault -> desbloqueo único y nueva lectura
    const householdRows = await openDbs[openDbs.length - 1].query<{ id: string }>(
      'SELECT id FROM household',
    );
    await keyVault.clearKey(householdRows[0].id);

    await user.click(screen.getByRole('button', { name: /ver ticket de ticket super/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/clave maestra/i);
    await user.click(screen.getByRole('button', { name: /cerrar/i }));

    const unlockInput = await screen.findByLabelText(/clave maestra del hogar/i);
    await user.type(unlockInput, 'clave-ticket-2026');
    await user.click(screen.getByRole('button', { name: /desbloquear clave/i }));
    expect(
      await screen.findByText(/clave maestra desbloqueada en este dispositivo/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /ver ticket de ticket super/i }));
    expect(await screen.findByRole('img', { name: /ticket de ticket super/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /cerrar/i }));
  }, 15_000);

  it('gestiona planificaciones en la pestaña Pendientes, confirma un pendiente reflejándolo en Movimientos y oculta pendientes personales a otros usuarios', async () => {
    setNavigatorOnline(true);
    const user = userEvent.setup();

    render(<App servicesFactory={createTestServicesFactory(true)} />);

    // 1. Setup hogar con Ana + segundo miembro Luis
    await screen.findByRole('heading', { name: /configura tu hogar/i });
    await user.type(screen.getByLabelText(/nombre del hogar/i), 'Casa Plan');
    await user.type(screen.getByLabelText(/^clave maestra/i), 'clave-plan-2026');
    await user.type(screen.getByLabelText(/confirmar clave maestra/i), 'clave-plan-2026');
    await user.type(screen.getByLabelText(/tu nombre/i), 'Ana');
    await user.type(screen.getByLabelText(/^tu pin/i), '1234');
    await user.click(screen.getByRole('button', { name: /crear hogar/i }));
    await screen.findByText(/sesión: ana/i);

    await user.click(screen.getByRole('tab', { name: /hogar/i }));
    await user.click(screen.getByRole('button', { name: /\+ añadir conviviente/i }));
    await user.type(screen.getByLabelText(/nombre del nuevo miembro/i), 'Luis');
    await user.type(screen.getByLabelText(/pin inicial/i), '5678');
    await user.click(screen.getByRole('button', { name: /añadir miembro/i }));
    await screen.findByText('Luis');

    // 2. Crear Cuenta Casa (compartida, 1000 EUR) y Ahorro Ana (personal, 500 EUR)
    await user.click(screen.getByRole('tab', { name: /cuentas/i }));
    await user.click(screen.getByRole('button', { name: /\+ nueva cuenta/i }));
    await user.type(screen.getByLabelText(/nombre de la cuenta/i), 'Cuenta Casa');
    await user.selectOptions(screen.getByLabelText(/visibilidad/i), 'shared');
    const bal1 = screen.getByLabelText(/saldo inicial/i);
    await user.clear(bal1);
    await user.type(bal1, '1000');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    await screen.findByText('Cuenta Casa');

    await user.click(screen.getByRole('button', { name: /\+ nueva cuenta/i }));
    await user.type(screen.getByLabelText(/nombre de la cuenta/i), 'Ahorro Ana');
    await user.selectOptions(screen.getByLabelText(/visibilidad/i), 'personal');
    const bal2 = screen.getByLabelText(/saldo inicial/i);
    await user.clear(bal2);
    await user.type(bal2, '500');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    await screen.findByText('Ahorro Ana');

    // 3. Pestaña Pendientes: crear regla puntual compartida hoy y regla puntual personal hoy
    await user.click(screen.getByRole('tab', { name: /pendientes/i }));
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    await user.click(screen.getByRole('button', { name: /\+ nueva planificación/i }));
    await user.type(screen.getByLabelText(/nombre de la planificación/i), 'Internet fibra');
    await user.type(screen.getByLabelText(/importe orientativo/i), '40');
    await user.selectOptions(screen.getByLabelText(/periodicidad/i), 'once');
    const startInput = screen.getByLabelText(/fecha de inicio/i);
    await user.clear(startInput);
    await user.type(startInput, todayIso);
    await user.click(screen.getByRole('button', { name: /crear planificación/i }));
    expect(await screen.findByRole('button', { name: /confirmar internet fibra/i })).toBeInTheDocument();

    // Regla personal de Ana (invisible para Luis)
    await user.click(screen.getByRole('button', { name: /\+ nueva planificación/i }));
    const ruleAccountSelect = screen.getByLabelText(/^cuenta de la planificación/i);
    const personalOpt = Array.from(ruleAccountSelect.querySelectorAll('option')).find(
      (o) => o.textContent === 'Ahorro Ana',
    )!;
    await user.selectOptions(ruleAccountSelect, personalOpt.value);
    await user.type(screen.getByLabelText(/nombre de la planificación/i), 'Suscripción secreta');
    await user.type(screen.getByLabelText(/importe orientativo/i), '15');
    await user.selectOptions(screen.getByLabelText(/periodicidad/i), 'once');
    const startInput2 = screen.getByLabelText(/fecha de inicio/i);
    await user.clear(startInput2);
    await user.type(startInput2, todayIso);
    await user.click(screen.getByRole('button', { name: /crear planificación/i }));
    expect(await screen.findByRole('button', { name: /confirmar suscripción secreta/i })).toBeInTheDocument();

    // 4. Cambiar a Luis: solo ve 1 pendiente (Internet fibra), nunca Suscripción secreta
    await user.click(screen.getByRole('button', { name: /cambiar usuario/i }));
    await user.click(await screen.findByRole('button', { name: /luis/i }));
    await user.type(screen.getByLabelText(/pin de luis/i), '5678');
    await user.click(screen.getByRole('button', { name: /entrar/i }));
    await screen.findByText(/sesión: luis/i);

    const pendingTab = screen.getByRole('tab', { name: /pendientes/i });
    expect(pendingTab).toHaveTextContent('1');

    await user.click(pendingTab);
    expect(await screen.findByRole('button', { name: /confirmar internet fibra/i })).toBeInTheDocument();
    expect(screen.queryByText(/suscripción secreta/i)).not.toBeInTheDocument();

    // 5. Luis confirma Internet fibra ajustando a 38,50 -> aparece en Movimientos y saldo queda en 961,50 EUR
    await user.click(screen.getByRole('button', { name: /confirmar internet fibra/i }));
    const realAmount = screen.getByLabelText(/importe real/i);
    await user.clear(realAmount);
    await user.type(realAmount, '38,50');
    await user.click(screen.getByRole('button', { name: /guardar confirmación/i }));

    await user.click(screen.getByRole('tab', { name: /movimientos/i }));
    expect(await screen.findByText('Internet fibra')).toBeInTheDocument();
    expect(screen.getByText(/961,50/)).toBeInTheDocument();
  }, 15_000);

  it('crea presupuestos en la pestaña Presupuestos, agrega gastos de subcategorías bajo la categoría padre y oculta presupuestos personales a otros usuarios', async () => {
    setNavigatorOnline(true);
    const user = userEvent.setup();

    render(<App servicesFactory={createTestServicesFactory(true)} />);

    // 1. Setup hogar con Ana y segundo miembro Luis
    await screen.findByRole('heading', { name: /configura tu hogar/i });
    await user.type(screen.getByLabelText(/nombre del hogar/i), 'Casa Presup');
    await user.type(screen.getByLabelText(/^clave maestra/i), 'clave-presup-2026');
    await user.type(screen.getByLabelText(/confirmar clave maestra/i), 'clave-presup-2026');
    await user.type(screen.getByLabelText(/tu nombre/i), 'Ana');
    await user.type(screen.getByLabelText(/^tu pin/i), '1234');
    await user.click(screen.getByRole('button', { name: /crear hogar/i }));
    await screen.findByText(/sesión: ana/i);

    await user.click(screen.getByRole('tab', { name: /hogar/i }));
    await user.click(screen.getByRole('button', { name: /\+ añadir conviviente/i }));
    await user.type(screen.getByLabelText(/nombre del nuevo miembro/i), 'Luis');
    await user.type(screen.getByLabelText(/pin inicial/i), '5678');
    await user.click(screen.getByRole('button', { name: /añadir miembro/i }));
    await screen.findByText('Luis');

    // 2. Crear Cuenta Casa (compartida) y Ahorro Ana (personal)
    await user.click(screen.getByRole('tab', { name: /cuentas/i }));
    await user.click(screen.getByRole('button', { name: /\+ nueva cuenta/i }));
    await user.type(screen.getByLabelText(/nombre de la cuenta/i), 'Cuenta Casa');
    await user.selectOptions(screen.getByLabelText(/visibilidad/i), 'shared');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    await screen.findByText('Cuenta Casa');

    await user.click(screen.getByRole('button', { name: /\+ nueva cuenta/i }));
    await user.type(screen.getByLabelText(/nombre de la cuenta/i), 'Ahorro Ana');
    await user.selectOptions(screen.getByLabelText(/visibilidad/i), 'personal');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    await screen.findByText('Ahorro Ana');

    // 3. Registrar gastos en subcategorías de Casa: Electricidad (100 EUR) y Alquiler (400 EUR)
    await user.click(screen.getByRole('tab', { name: /movimientos/i }));
    await user.click(screen.getByRole('button', { name: /\+ añadir movimiento/i }));
    const catSelect1 = screen.getByLabelText(/^categoría$/i);
    const luzOpt = Array.from(catSelect1.querySelectorAll('option')).find((o) =>
      o.textContent?.includes('Electricidad'),
    )!;
    await user.type(screen.getByLabelText(/^importe/i), '100');
    await user.selectOptions(catSelect1, luzOpt.value);
    await user.type(screen.getByLabelText(/descripción/i), 'Luz mes');
    await user.click(screen.getByRole('button', { name: /registrar movimiento/i }));
    await screen.findByText('Luz mes');

    await user.click(screen.getByRole('button', { name: /\+ añadir movimiento/i }));
    const catSelect2 = screen.getByLabelText(/^categoría$/i);
    const alqOpt = Array.from(catSelect2.querySelectorAll('option')).find((o) =>
      o.textContent?.includes('Alquiler'),
    )!;
    await user.type(screen.getByLabelText(/^importe/i), '400');
    await user.selectOptions(catSelect2, alqOpt.value);
    await user.type(screen.getByLabelText(/descripción/i), 'Alquiler mes');
    await user.click(screen.getByRole('button', { name: /registrar movimiento/i }));
    await screen.findByText('Alquiler mes');

    // 4. Pestaña Presupuestos: crear presupuesto mensual compartido sobre categoría padre "Casa" (límite 600 EUR)
    await user.click(screen.getByRole('tab', { name: /presupuestos/i }));
    await user.click(screen.getByRole('button', { name: /\+ nuevo presupuesto/i }));
    await user.type(screen.getByLabelText(/nombre del presupuesto/i), 'Tope Casa');
    await user.type(screen.getByLabelText(/límite de gasto/i), '600');
    await user.click(screen.getByRole('checkbox', { name: /cuenta casa/i }));
    await user.click(screen.getByRole('checkbox', { name: /^casa \(incluye subcategorías\)$/i }));
    await user.click(screen.getByRole('button', { name: /crear presupuesto/i }));

    // 500 / 600 EUR = 83% -> estado Cerca del límite
    expect(await screen.findByText('Tope Casa')).toBeInTheDocument();
    expect(screen.getByText(/500,00/)).toBeInTheDocument();
    expect(screen.getByText(/cerca del límite/i)).toBeInTheDocument();

    // Crear presupuesto con cuenta personal de Ana -> invisible para Luis
    await user.click(screen.getByRole('button', { name: /\+ nuevo presupuesto/i }));
    await user.type(screen.getByLabelText(/nombre del presupuesto/i), 'Caprichos Ana');
    await user.type(screen.getByLabelText(/límite de gasto/i), '200');
    await user.click(screen.getByRole('checkbox', { name: /ahorro ana/i }));
    await user.click(screen.getByRole('checkbox', { name: /^casa \(incluye subcategorías\)$/i }));
    await user.click(screen.getByRole('button', { name: /crear presupuesto/i }));
    expect(await screen.findByText('Caprichos Ana')).toBeInTheDocument();

    // 5. Cambiar a Luis: ve "Tope Casa" (compartido), nunca "Caprichos Ana" (personal de Ana)
    await user.click(screen.getByRole('button', { name: /cambiar usuario/i }));
    await user.click(await screen.findByRole('button', { name: /luis/i }));
    await user.type(screen.getByLabelText(/pin de luis/i), '5678');
    await user.click(screen.getByRole('button', { name: /entrar/i }));
    await screen.findByText(/sesión: luis/i);

    await user.click(screen.getByRole('tab', { name: /presupuestos/i }));
    expect(await screen.findByText('Tope Casa')).toBeInTheDocument();
    expect(screen.queryByText('Caprichos Ana')).not.toBeInTheDocument();
  }, 15_000);

  it('muestra aviso y modal de conflictos solo al usuario autorizado y actualiza los datos al resolverlos', async () => {
    setNavigatorOnline(true);
    const user = userEvent.setup();
    const cloud = createMemoryStorageProvider();

    // Preparar 2 dispositivos compartiendo cloud con un conflicto compartido y otro personal de Ana
    const dbA = await createInMemorySqliteExecutor();
    const dbB = await createInMemorySqliteExecutor();
    openDbs.push(dbA, dbB);

    const svcA = await createAppServices(dbA, {
      cryptoConfig: FAST_CRYPTO,
      storageProvider: cloud,
    });
    const svcB = await createAppServices(dbB, {
      cryptoConfig: FAST_CRYPTO,
      storageProvider: cloud,
    });

    const { household, firstMember: ana } =
      await svcA.householdService.setupHousehold({
        householdName: 'Casa UI Conflict',
        currency: 'EUR',
        masterPassphrase: 'clave-ui-conflict',
        masterPassphraseConfirm: 'clave-ui-conflict',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      });
    const luis = await svcA.memberService.addMember({
      householdId: household.id,
      name: 'Luis',
      pin: '5678',
    });
    const sharedAcc = await svcA.accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Cuenta Casa',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 100_000,
    });
    const personalAcc = await svcA.accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Ahorro Privado Ana',
      type: 'savings',
      visibility: 'personal',
      initialBalanceCents: 20_000,
    });
    const personalTx = await svcA.transactionService.createTransaction({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: personalAcc.id,
      amountCents: 1000,
      transactionDate: '2027-01-10',
      description: 'Secreto Ana',
    });
    const sharedTx = await svcA.transactionService.createTransaction({
      householdId: household.id,
      actorUserId: ana.id,
      type: 'expense',
      accountId: sharedAcc.id,
      amountCents: 4000,
      transactionDate: '2027-01-10',
      description: 'Compra compartida',
    });

    await svcA.syncService!.syncNow();
    await svcB.syncService!.hydrateFromRemote('clave-ui-conflict');

    // Divergencias offline en ambos
    await svcA.transactionService.updateTransaction({
      transactionId: personalTx.id,
      actorUserId: ana.id,
      accountId: personalAcc.id,
      counterpartAccountId: null,
      amountCents: 1200,
      categoryId: null,
      transactionDate: '2027-01-10',
      description: 'Secreto A',
    });
    await svcB.transactionService.updateTransaction({
      transactionId: personalTx.id,
      actorUserId: ana.id,
      accountId: personalAcc.id,
      counterpartAccountId: null,
      amountCents: 1800,
      categoryId: null,
      transactionDate: '2027-01-10',
      description: 'Secreto B',
    });
    await svcA.transactionService.updateTransaction({
      transactionId: sharedTx.id,
      actorUserId: ana.id,
      accountId: sharedAcc.id,
      counterpartAccountId: null,
      amountCents: 4500,
      categoryId: null,
      transactionDate: '2027-01-10',
      description: 'Compra Ana',
    });
    await svcB.transactionService.updateTransaction({
      transactionId: sharedTx.id,
      actorUserId: luis.id,
      accountId: sharedAcc.id,
      counterpartAccountId: null,
      amountCents: 5200,
      categoryId: null,
      transactionDate: '2027-01-10',
      description: 'Compra Luis',
    });

    await svcA.syncService!.syncNow();
    await svcB.syncService!.syncNow();

    // Montar App sobre dispositivo B y entrar como Luis -> solo ve 1 conflicto (el compartido)
    render(<App servicesFactory={async () => svcB} />);
    await user.click(await screen.findByRole('button', { name: /luis/i }));
    await user.type(screen.getByLabelText(/pin de luis/i), '5678');
    await user.click(screen.getByRole('button', { name: /entrar/i }));

    expect(
      await screen.findByText(/1 conflicto de sincronización/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /revisar conflictos/i }));

    const dialog = screen.getByRole('dialog', {
      name: /conflictos de sincronización/i,
    });
    expect(dialog).toHaveTextContent(/compra luis/i);
    expect(dialog).toHaveTextContent(/compra ana/i);
    expect(dialog).not.toHaveTextContent(/secreto/i);

    // Luis elige versión remota (Compra Ana · 45,00) -> conflicto desaparece y el historial se actualiza
    await user.click(screen.getByRole('button', { name: /elegir versión remota/i }));
    expect(await screen.findByText('Compra Ana')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /cerrar/i }));
    expect(
      screen.queryByRole('button', { name: /revisar conflictos/i }),
    ).not.toBeInTheDocument();
  }, 15_000);

  it('exige confirmación en acciones irreversibles (movimiento y ticket) y mantiene inmediatas las recuperables (archivar cuenta/categoría y pausar planificación)', async () => {
    setNavigatorOnline(true);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ticket-confirm-e2e');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const user = userEvent.setup();

    render(<App servicesFactory={createTestServicesFactory(true)} />);

    // 1. Setup hogar y crear Cuenta Casa
    await screen.findByRole('heading', { name: /configura tu hogar/i });
    await user.type(screen.getByLabelText(/nombre del hogar/i), 'Casa Confirm');
    await user.type(screen.getByLabelText(/^clave maestra/i), 'clave-confirm-2026');
    await user.type(screen.getByLabelText(/confirmar clave maestra/i), 'clave-confirm-2026');
    await user.type(screen.getByLabelText(/tu nombre/i), 'Ana');
    await user.type(screen.getByLabelText(/^tu pin/i), '1234');
    await user.click(screen.getByRole('button', { name: /crear hogar/i }));
    await screen.findByText(/sesión: ana/i);

    await user.click(screen.getByRole('tab', { name: /cuentas/i }));
    await user.click(screen.getByRole('button', { name: /\+ nueva cuenta/i }));
    await user.type(screen.getByLabelText(/nombre de la cuenta/i), 'Cuenta Casa');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    await screen.findByText('Cuenta Casa');

    // 2. Crear gasto con ticket y probar confirmación de borrado de ticket + borrado de movimiento
    await user.click(screen.getByRole('tab', { name: /movimientos/i }));
    await user.click(screen.getByRole('button', { name: /\+ añadir movimiento/i }));
    const fileInput = screen.getByLabelText(/elegir imagen del ticket/i);
    await user.upload(
      fileInput,
      new File([new Uint8Array([1, 2, 3, 4])], 'ticket.jpg', { type: 'image/jpeg' }),
    );
    await user.type(screen.getByLabelText(/^importe/i), '25');
    await user.type(screen.getByLabelText(/descripción/i), 'Cena fuera');
    await user.click(screen.getByRole('button', { name: /registrar movimiento/i }));
    expect(await screen.findByText('Cena fuera')).toBeInTheDocument();

    // Eliminar ticket: cancelar deja visor abierto; confirmar elimina el ticket conservando el movimiento
    await user.click(screen.getByRole('button', { name: /ver ticket de cena fuera/i }));
    await screen.findByRole('img', { name: /ticket de cena fuera/i });
    await user.click(screen.getByRole('button', { name: /eliminar ticket/i }));
    const ticketConfirm = screen.getByRole('alertdialog', { name: /eliminar ticket/i });
    await user.click(within(ticketConfirm).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: /ticket de cena fuera/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /eliminar ticket/i }));
    const ticketConfirm2 = screen.getByRole('alertdialog', { name: /eliminar ticket/i });
    await user.click(
      within(ticketConfirm2).getByRole('button', { name: /eliminar ticket/i }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Cena fuera')).toBeInTheDocument();

    // Eliminar movimiento: cancelar conserva el movimiento; confirmar lo elimina
    await user.click(screen.getByRole('button', { name: /eliminar cena fuera/i }));
    const txConfirm = screen.getByRole('alertdialog', { name: /eliminar movimiento/i });
    await user.click(within(txConfirm).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByText('Cena fuera')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /eliminar cena fuera/i }));
    const txConfirm2 = screen.getByRole('alertdialog', { name: /eliminar movimiento/i });
    await user.click(
      within(txConfirm2).getByRole('button', { name: /eliminar movimiento/i }),
    );
    expect(screen.queryByText('Cena fuera')).not.toBeInTheDocument();

    // 3. Crear planificación y comprobar que Pausar es inmediato (sin alertdialog)
    await user.click(screen.getByRole('tab', { name: /pendientes/i }));
    await user.click(screen.getByRole('button', { name: /\+ nueva planificación/i }));
    await user.type(screen.getByLabelText(/nombre de la planificación/i), 'Gimnasio');
    await user.type(screen.getByLabelText(/importe orientativo/i), '35');
    await user.click(screen.getByRole('button', { name: /crear planificación/i }));
    const pauseBtn = await screen.findByRole('button', { name: /pausar gimnasio/i });
    await user.click(pauseBtn);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /reactivar gimnasio/i })).toBeInTheDocument();

    // 4. Comprobar que Archivar categoría es inmediato (sin alertdialog)
    await user.click(screen.getByRole('tab', { name: /categorías/i }));
    await user.click(screen.getByRole('button', { name: /^archivar electricidad$/i }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(await screen.findByText(/categoría archivada/i)).toBeInTheDocument();

    // 5. Comprobar que Archivar cuenta es inmediato (sin alertdialog)
    await user.click(screen.getByRole('tab', { name: /cuentas/i }));
    await user.click(screen.getByRole('button', { name: /^archivar cuenta casa$/i }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(await screen.findByText(/cuenta archivada/i)).toBeInTheDocument();
  }, 15_000);

  it('permite incorporar un segundo dispositivo desde Google Drive, acceder con PIN, sincronizar manualmente y desconectar sin perder datos', async () => {
    setNavigatorOnline(true);
    const user = userEvent.setup();
    const sharedCloud = createMemoryStorageProvider();

    // 1. Dispositivo A crea hogar con Ana y Luis + Cuenta Casa y sincroniza a sharedCloud
    const dbA = await createInMemorySqliteExecutor();
    openDbs.push(dbA);
    const svcA = await createAppServices(dbA, {
      cryptoConfig: FAST_CRYPTO,
      storageProvider: sharedCloud,
    });
    const { household, firstMember: ana } =
      await svcA.householdService.setupHousehold({
        householdName: 'Casa Nube',
        currency: 'EUR',
        masterPassphrase: 'clave-nube-2027',
        masterPassphraseConfirm: 'clave-nube-2027',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      });
    await svcA.memberService.addMember({
      householdId: household.id,
      name: 'Luis',
      pin: '5678',
    });
    await svcA.accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Cuenta Compartida Nube',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 75_000,
    });
    await svcA.syncService!.syncNow();

    // 2. Dispositivo B arranca vacío con OAuth ya conectado (sin carpeta todavía)
    const dbB = await createInMemorySqliteExecutor();
    openDbs.push(dbB);
    const sessionStoreB = createMemoryDriveSessionStore({
      accessToken: 'tok-b',
      refreshToken: 'ref-b',
      expiresAt: Date.now() + 3_600_000,
      folderId: null,
      folderName: null,
      autoSyncOnOnline: true,
      lastSyncedAt: null,
    });
    const svcB = await createAppServices(dbB, {
      cryptoConfig: FAST_CRYPTO,
      driveSessionStore: sessionStoreB,
      driveStorageProviderFactory: () => sharedCloud,
      googleClientId: 'test-client-id',
    });

    render(<App servicesFactory={async () => svcB} />);

    // Cambiar a pestaña de onboarding "Unirme desde Google Drive"
    await user.click(
      await screen.findByRole('button', { name: /unirme desde google drive/i }),
    );
    await user.type(
      screen.getByLabelText(/enlace o id de carpeta compartida/i),
      'https://drive.google.com/drive/folders/1CasaNubeFolder?usp=sharing',
    );
    await user.type(
      screen.getByLabelText(/clave maestra del hogar/i),
      'clave-nube-2027',
    );
    await user.click(
      screen.getByRole('button', { name: /descargar y unir dispositivo/i }),
    );

    // 3. Pasa automáticamente a la pantalla de PIN -> Luis inicia sesión y ve Cuenta Compartida Nube
    await user.click(await screen.findByRole('button', { name: /luis/i }));
    await user.type(screen.getByLabelText(/pin de luis/i), '5678');
    await user.click(screen.getByRole('button', { name: /entrar/i }));

    expect(await screen.findByText(/sesión: luis/i)).toBeInTheDocument();
    expect(
      await screen.findByText('Cuenta Compartida Nube', { selector: 'span' }),
    ).toBeInTheDocument();

    // 4. En pestaña Hogar -> tarjeta DriveSyncCard permite Sincronizar ahora y Desconectar preservando datos
    await user.click(screen.getByRole('tab', { name: /hogar/i }));
    expect(screen.getByText(/1CasaNubeFolder/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /sincronizar ahora/i }));
    expect(await screen.findByText(/sincronización completada/i)).toBeInTheDocument();

    // Autosincronización al evento online: A crea otra cuenta, sincroniza, B recibe evento online y se refresca
    await svcA.accountService.createAccount({
      householdId: household.id,
      creatorUserId: ana.id,
      name: 'Cuenta AutoSync',
      type: 'savings',
      visibility: 'shared',
      initialBalanceCents: 10_000,
    });
    await svcA.syncService!.syncNow();

    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });

    await user.click(screen.getByRole('tab', { name: /cuentas/i }));
    expect(await screen.findByText('Cuenta AutoSync')).toBeInTheDocument();

    // Desconectar Drive en Hogar mantiene intacto el hogar local
    await user.click(screen.getByRole('tab', { name: /hogar/i }));
    await user.click(screen.getByRole('button', { name: /desconectar google drive/i }));
    expect(
      await screen.findByRole('button', { name: /conectar google drive/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/sesión: luis/i)).toBeInTheDocument();
  }, 15_000);

  it('muestra aviso recuperable con botón Reintentar ante OPFS_LOCKED y cierra SQLite al dispararse pagehide', async () => {
    setNavigatorOnline(true);
    const user = userEvent.setup();

    const rawDb = await createInMemorySqliteExecutor();
    const closeSpy = vi.spyOn(rawDb, 'close');
    const db: SqlExecutor = {
      ...rawDb,
      isPersistent: true,
      close: async () => {
        await closeSpy();
      },
    };
    openDbs.push(db);
    const svc = await createAppServices(db, {
      cryptoConfig: FAST_CRYPTO,
      keyVault: createMemoryKeyVault(),
      blobStore: createMemoryReceiptBlobStore(),
    });
    await svc.householdService.setupHousehold({
      householdName: 'Casa Persistida',
      currency: 'EUR',
      masterPassphrase: 'clave-persistida-2027',
      masterPassphraseConfirm: 'clave-persistida-2027',
      firstMemberName: 'Ana',
      firstMemberPin: '1234',
    });

    let attempts = 0;
    const factory = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new OpfsLockedError();
      }
      return svc;
    });

    render(<App servicesFactory={factory} />);

    // Primer arranque bloqueado: aviso claro sin perder datos y con botón Reintentar
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/otra pestaña o ventana/i);
    const retryBtn = screen.getByRole('button', { name: /reintentar/i });
    await user.click(retryBtn);

    // Al reintentar, recupera el hogar existente (pantalla de PIN de Casa Persistida)
    expect(
      await screen.findByRole('heading', { name: /casa persistida/i }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /ana/i })).toBeInTheDocument();

    // Al salir de la página (pagehide), cierra SQLite ordenadamente
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('construye primero la URL OAuth y cierra SQLite justo antes de redirigir a Google Drive', async () => {
    setNavigatorOnline(true);
    const user = userEvent.setup();
    const events: string[] = [];

    const rawDb = await createInMemorySqliteExecutor();
    const db: SqlExecutor = {
      ...rawDb,
      isPersistent: true,
      close: async () => {
        events.push('db.close');
        await rawDb.close();
      },
    };
    openDbs.push(db);

    const svc = await createAppServices(db, {
      cryptoConfig: FAST_CRYPTO,
      googleClientId: 'client-id-redirect-test',
    });

    const originalBuild = svc.cloudSync.buildConnectUrl.bind(svc.cloudSync);
    vi.spyOn(svc.cloudSync, 'buildConnectUrl').mockImplementation(async (uri) => {
      events.push('buildConnectUrl');
      return originalBuild(uri);
    });

    const navigateSpy = vi.fn((url: string) => {
      events.push(`navigate:${new URL(url).hostname}`);
    });

    render(
      <App
        servicesFactory={async () => svc}
        navigateToUrl={navigateSpy}
      />,
    );

    // Desde onboarding -> Unirme desde Google Drive -> Conectar Google Drive
    await user.click(
      await screen.findByRole('button', { name: /unirme desde google drive/i }),
    );
    await user.click(
      screen.getByRole('button', { name: /conectar google drive/i }),
    );

    expect(navigateSpy).toHaveBeenCalledTimes(1);
    expect(events).toEqual([
      'buildConnectUrl',
      'db.close',
      'navigate:accounts.google.com',
    ]);
  });

  it('no cierra SQLite si buildConnectUrl falla antes de redirigir a Google Drive', async () => {
    setNavigatorOnline(true);
    const user = userEvent.setup();

    const rawDb = await createInMemorySqliteExecutor();
    const closeSpy = vi.spyOn(rawDb, 'close');
    const db: SqlExecutor = {
      ...rawDb,
      isPersistent: true,
      close: async () => {
        await closeSpy();
      },
    };
    openDbs.push(db);

    const svc = await createAppServices(db, {
      cryptoConfig: FAST_CRYPTO,
      googleClientId: 'client-id-fail-test',
    });
    vi.spyOn(svc.cloudSync, 'buildConnectUrl').mockRejectedValue(
      new Error('Error construyendo URL OAuth'),
    );
    const navigateSpy = vi.fn();

    render(
      <App
        servicesFactory={async () => svc}
        navigateToUrl={navigateSpy}
      />,
    );

    await user.click(
      await screen.findByRole('button', { name: /unirme desde google drive/i }),
    );
    await user.click(
      screen.getByRole('button', { name: /conectar google drive/i }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /error construyendo url oauth/i,
    );
    expect(closeSpy).not.toHaveBeenCalled();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('permite importar una copia .huchbackup al iniciar sin hogar y restaurar otra copia en cualquier momento desde Hogar', async () => {
    setNavigatorOnline(true);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:backup-download');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const user = userEvent.setup();

    // 1. Generar dos copias reales desde dos hogares distintos
    const dbOrigin1 = await createInMemorySqliteExecutor();
    const dbOrigin2 = await createInMemorySqliteExecutor();
    openDbs.push(dbOrigin1, dbOrigin2);

    const svc1 = await createAppServices(dbOrigin1, { cryptoConfig: FAST_CRYPTO });
    const { household: hh1, firstMember: ana } =
      await svc1.householdService.setupHousehold({
        householdName: 'Casa Backup Uno',
        currency: 'EUR',
        masterPassphrase: 'clave-backup-uno',
        masterPassphraseConfirm: 'clave-backup-uno',
        firstMemberName: 'Ana',
        firstMemberPin: '1234',
      });
    await svc1.accountService.createAccount({
      householdId: hh1.id,
      creatorUserId: ana.id,
      name: 'Cuenta Uno',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 12_345,
    });
    const backup1 = await svc1.backupService.exportBackup();

    const svc2 = await createAppServices(dbOrigin2, { cryptoConfig: FAST_CRYPTO });
    const { household: hh2, firstMember: luis } =
      await svc2.householdService.setupHousehold({
        householdName: 'Casa Backup Dos',
        currency: 'EUR',
        masterPassphrase: 'clave-backup-dos',
        masterPassphraseConfirm: 'clave-backup-dos',
        firstMemberName: 'Luis',
        firstMemberPin: '5678',
      });
    await svc2.accountService.createAccount({
      householdId: hh2.id,
      creatorUserId: luis.id,
      name: 'Cuenta Dos',
      type: 'checking',
      visibility: 'shared',
      initialBalanceCents: 98_765,
    });
    const backup2 = await svc2.backupService.exportBackup();

    // 2. Dispositivo destino vacío -> elegir "Importar copia de seguridad" en onboarding
    render(<App servicesFactory={createTestServicesFactory(true)} />);
    expect(
      await screen.findByRole('button', { name: /nuevo hogar/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /unirme desde google drive/i }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /importar copia de seguridad/i }),
    );
    const file1 = new File([backup1.bytes], backup1.filename, {
      type: 'application/json',
    });
    await user.upload(
      screen.getByLabelText(/archivo de copia de seguridad/i),
      file1,
    );
    await user.type(
      screen.getByLabelText(/clave maestra de la copia/i),
      'clave-backup-uno',
    );
    await user.click(
      screen.getByRole('button', { name: /importar y restaurar/i }),
    );

    // Pasa a pantalla de PIN de Casa Backup Uno -> entrar como Ana y ver Cuenta Uno
    expect(
      await screen.findByRole('heading', { name: /casa backup uno/i }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /ana/i }));
    await user.type(screen.getByLabelText(/pin de ana/i), '1234');
    await user.click(screen.getByRole('button', { name: /entrar/i }));

    expect(await screen.findByText(/sesión: ana/i)).toBeInTheDocument();
    expect(
      await screen.findByText('Cuenta Uno', { selector: 'span' }),
    ).toBeInTheDocument();

    // 3. Desde Hogar -> restaurar Casa Backup Dos sobre Casa Backup Uno
    await user.click(screen.getByRole('tab', { name: /hogar/i }));
    await user.click(
      screen.getByRole('button', { name: /restaurar copia de seguridad/i }),
    );
    const restoreDialog = screen.getByRole('dialog', {
      name: /restaurar copia de seguridad/i,
    });
    const file2 = new File([backup2.bytes], backup2.filename, {
      type: 'application/json',
    });
    await user.upload(
      within(restoreDialog).getByLabelText(/archivo de copia de seguridad/i),
      file2,
    );
    await user.type(
      within(restoreDialog).getByLabelText(/clave maestra de la copia/i),
      'clave-backup-dos',
    );
    await user.click(
      within(restoreDialog).getByRole('button', {
        name: /reemplazar hogar y restaurar/i,
      }),
    );

    // Cierra sesión anterior y muestra pantalla de PIN de Casa Backup Dos -> Luis entra y ve Cuenta Dos
    expect(
      await screen.findByRole('heading', { name: /casa backup dos/i }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /luis/i }));
    await user.type(screen.getByLabelText(/pin de luis/i), '5678');
    await user.click(screen.getByRole('button', { name: /entrar/i }));

    expect(await screen.findByText(/sesión: luis/i)).toBeInTheDocument();
    expect(
      await screen.findByText('Cuenta Dos', { selector: 'span' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Cuenta Uno')).not.toBeInTheDocument();
  }, 15_000);

  it('desde Hogar muestra el aviso preventivo al conectar Drive, permite descargar copia y cierra SQLite antes de redirigir', async () => {
    setNavigatorOnline(true);
    window.localStorage.clear();
    const createUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:drive-pre-backup');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const user = userEvent.setup();

    const rawDb = await createInMemorySqliteExecutor();
    const closeSpy = vi.spyOn(rawDb, 'close');
    const db: SqlExecutor = {
      ...rawDb,
      isPersistent: true,
      close: async () => {
        await closeSpy();
      },
    };
    openDbs.push(db);

    const svc = await createAppServices(db, {
      cryptoConfig: FAST_CRYPTO,
      googleClientId: 'client-id-hogar-warning',
    });
    await svc.householdService.setupHousehold({
      householdName: 'Casa Aviso Drive',
      currency: 'EUR',
      masterPassphrase: 'clave-aviso-drive',
      masterPassphraseConfirm: 'clave-aviso-drive',
      firstMemberName: 'Ana',
      firstMemberPin: '1234',
    });
    const navigateSpy = vi.fn();

    render(
      <App servicesFactory={async () => svc} navigateToUrl={navigateSpy} />,
    );

    // Entrar como Ana e ir a Hogar
    await user.click(await screen.findByRole('button', { name: /ana/i }));
    await user.type(screen.getByLabelText(/pin de ana/i), '1234');
    await user.click(screen.getByRole('button', { name: /entrar/i }));
    await screen.findByText(/sesión: ana/i);

    await user.click(screen.getByRole('tab', { name: /hogar/i }));
    await user.click(
      screen.getByRole('button', { name: /conectar google drive/i }),
    );

    // Modal preventivo visible -> descargar copia y luego continuar hacia Google
    const dialog = screen.getByRole('dialog', {
      name: /antes de conectar google drive/i,
    });
    expect(navigateSpy).not.toHaveBeenCalled();

    await user.click(
      within(dialog).getByRole('button', { name: /descargar copia de seguridad/i }),
    );
    expect(
      await within(dialog).findByText(/copia de seguridad descargada/i),
    ).toBeInTheDocument();
    expect(createUrlSpy).toHaveBeenCalledTimes(1);

    await user.click(
      within(dialog).getByRole('button', { name: /continuar con google drive/i }),
    );
    await vi.waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledTimes(1);
    });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  }, 15_000);

  it('mantiene la cabecera superior siempre fija sin overflow-x-hidden y gestiona el tema claro/oscuro/sistema aislado por usuario', async () => {
    setNavigatorOnline(true);
    const user = userEvent.setup();

    const { container } = render(
      <App servicesFactory={createTestServicesFactory(true)} />,
    );

    // Cabecera fija sin romper sticky (overflow-x-clip, nunca overflow-x-hidden)
    const rootShell = container.firstElementChild as HTMLElement;
    expect(rootShell).toHaveClass('overflow-x-clip');
    expect(rootShell).not.toHaveClass('overflow-x-hidden');
    const header = screen.getByRole('banner');
    expect(header).toHaveClass('sticky', 'top-0', 'z-30');

    // Sin sesión activa no se muestra el acceso a ajustes personales
    await screen.findByRole('heading', { name: /configura tu hogar/i });
    expect(
      screen.queryByRole('button', { name: /ajustes de/i }),
    ).not.toBeInTheDocument();

    // Crear hogar con Ana y añadir a Luis
    await user.type(screen.getByLabelText(/nombre del hogar/i), 'Casa Tema');
    await user.type(screen.getByLabelText(/^clave maestra/i), 'clave-tema-2027');
    await user.type(
      screen.getByLabelText(/confirmar clave maestra/i),
      'clave-tema-2027',
    );
    await user.type(screen.getByLabelText(/tu nombre/i), 'Ana');
    await user.type(screen.getByLabelText(/^tu pin/i), '1234');
    await user.click(screen.getByRole('button', { name: /crear hogar/i }));
    await screen.findByText(/sesión: ana/i);

    await user.click(screen.getByRole('tab', { name: /hogar/i }));
    await user.click(screen.getByRole('button', { name: /\+ añadir conviviente/i }));
    await user.type(screen.getByLabelText(/nombre del nuevo miembro/i), 'Luis');
    await user.type(screen.getByLabelText(/pin inicial/i), '5678');
    await user.click(screen.getByRole('button', { name: /añadir miembro/i }));
    await screen.findByText('Luis');

    // Ana abre Ajustes desde la cabecera y selecciona Oscuro
    await user.click(screen.getByRole('button', { name: /ajustes de ana/i }));
    const settingsDialog = screen.getByRole('dialog', { name: 'Ajustes de Ana' });
    await user.click(
      within(settingsDialog).getByRole('radio', { name: /oscuro/i }),
    );
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // Al pulsar Cambiar usuario (incluso con el modal abierto), se cierra el modal y vuelve al tema del SO (claro en jsdom)
    await user.click(within(settingsDialog).getByRole('button', { name: 'Cerrar' }));
    await user.click(screen.getByRole('button', { name: /cambiar usuario/i }));
    expect(screen.queryByRole('dialog', { name: /ajustes de/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /ajustes de/i }),
    ).not.toBeInTheDocument();
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Luis inicia sesión: sigue con su defecto (Sistema -> claro) y no hereda Oscuro de Ana
    await user.click(await screen.findByRole('button', { name: /luis/i }));
    await user.type(screen.getByLabelText(/pin de luis/i), '5678');
    await user.click(screen.getByRole('button', { name: /entrar/i }));
    await screen.findByText(/sesión: luis/i);
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Al volver a iniciar sesión como Ana, se restaura automáticamente Oscuro
    await user.click(screen.getByRole('button', { name: /cambiar usuario/i }));
    await user.click(await screen.findByRole('button', { name: /ana/i }));
    await user.type(screen.getByLabelText(/pin de ana/i), '1234');
    await user.click(screen.getByRole('button', { name: /entrar/i }));
    await screen.findByText(/sesión: ana/i);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  }, 15_000);

  it('muestra enlaces legales y de marca en el pie de página durante onboarding, acceso por PIN y sesión activa', async () => {
    setNavigatorOnline(true);
    const user = userEvent.setup();

    render(<App servicesFactory={createTestServicesFactory(true)} />);

    const assertFooterLinks = () => {
      const footer = screen.getByRole('contentinfo');
      const privacyLink = within(footer).getByRole('link', {
        name: /política de privacidad/i,
      });
      const termsLink = within(footer).getByRole('link', {
        name: /condiciones del servicio/i,
      });
      const landingLink = within(footer).getByRole('link', {
        name: /web de huchapp/i,
      });
      const changelogLink = within(footer).getByRole('link', {
        name: /historial de cambios|novedades/i,
      });

      expect(privacyLink).toHaveAttribute('href', '/privacidad/');
      expect(privacyLink).toHaveAttribute('target', '_blank');
      expect(privacyLink).toHaveAttribute('rel', 'noopener noreferrer');

      expect(termsLink).toHaveAttribute('href', '/condiciones/');
      expect(termsLink).toHaveAttribute('target', '_blank');
      expect(termsLink).toHaveAttribute('rel', 'noopener noreferrer');

      expect(changelogLink).toHaveAttribute('href', '/changelog/');
      expect(changelogLink).toHaveAttribute('target', '_blank');
      expect(changelogLink).toHaveAttribute('rel', 'noopener noreferrer');

      expect(landingLink).toHaveAttribute('href', 'https://manudev.es/huchapp/');
      expect(landingLink).toHaveAttribute('target', '_blank');
      expect(landingLink).toHaveAttribute('rel', 'noopener noreferrer');
    };

    // 1. Onboarding
    await screen.findByRole('heading', { name: /configura tu hogar/i });
    assertFooterLinks();

    // 2. Sesión activa tras crear hogar
    await user.type(screen.getByLabelText(/nombre del hogar/i), 'Casa Legal');
    await user.type(screen.getByLabelText(/^clave maestra/i), 'clave-legal-2027');
    await user.type(
      screen.getByLabelText(/confirmar clave maestra/i),
      'clave-legal-2027',
    );
    await user.type(screen.getByLabelText(/tu nombre/i), 'Ana');
    await user.type(screen.getByLabelText(/^tu pin/i), '1234');
    await user.click(screen.getByRole('button', { name: /crear hogar/i }));
    await screen.findByText(/sesión: ana/i);
    assertFooterLinks();

    // 2b. Pestaña Hogar muestra la versión actual y enlace directo a /changelog/
    await user.click(screen.getByRole('tab', { name: /hogar/i }));
    const aboutHeading = await screen.findByRole('heading', {
      name: /acerca de huchapp/i,
    });
    const aboutSection = aboutHeading.closest('section');
    expect(aboutSection).not.toBeNull();
    expect(within(aboutSection!).getByText(/^v\d+\.\d+\.\d+$/)).toBeInTheDocument();
    const householdChangelogLink = within(aboutSection!).getByRole('link', {
      name: /ver historial de cambios/i,
    });
    expect(householdChangelogLink).toHaveAttribute('href', '/changelog/');
    expect(householdChangelogLink).toHaveAttribute('target', '_blank');
    expect(householdChangelogLink).toHaveAttribute('rel', 'noopener noreferrer');

    // 3. Pantalla de acceso por PIN tras bloquear sesión
    await user.click(screen.getByRole('button', { name: /cambiar usuario/i }));
    await screen.findByRole('heading', { name: /casa legal/i });
    assertFooterLinks();
  }, 15_000);
});
