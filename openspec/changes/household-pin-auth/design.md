# Design: household-pin-auth

## Context

Ver `proposal.md` para la motivación y límites de este Slice 1. El repositorio ya cuenta con el shell PWA offline-first (`Vite 8 + React 19 + TypeScript + Tailwind CSS + vite-plugin-pwa`), `Vitest` + Testing Library y CI en PRs sobre Node 24.

Este bloque introduce la capa base de persistencia SQLite local y de identidad (hogar + miembros con PIN) sobre la que se apoyarán los Slices 2–7. En particular, el esquema y los metadatos criptográficos se diseñan compatibles con el modelo **hogar de confianza** y con el futuro motor de sincronización por deltas cifrados (Slice 5).

## Goals / Non-Goals

**Goals:**
- Ejecutar SQLite real en navegador offline sin requerir cabeceras COOP/COEP (`@sqlite.org/sqlite-wasm` con VFS `opfs-sahpool` en Web Worker).
- Ejecutar las mismas migraciones y consultas SQLite reales en los tests TDD de Vitest (instancia en memoria), sin mocks frágiles de SQL.
- Garantizar que ni la clave maestra del hogar ni los PINs de los miembros se almacenen jamás en texto plano.
- Proporcionar una experiencia *mobile-first* clara y rápida en Android y Windows para onboarding, desbloqueo por perfil + PIN, cambio rápido de usuario y administración de convivientes.

**Non-Goals:**
- No se almacena la clave maestra ni la sesión desbloqueada en `localStorage` persistente entre cierres completos (la sesión activa vive en memoria React para obligar al desbloqueo por PIN al reabrir la app).
- No se implementa aún el registro de operaciones `op_log` ni el cifrado de deltas para Google Drive (Slice 5); sí se incluyen desde ya las columnas `id` (UUID), `revision`, `created_at` y `updated_at` para evitar migraciones destructivas posteriores.
- No se gestionan todavía cuentas ni categorías (Slice 2).

## Decisions

### 1. `@sqlite.org/sqlite-wasm` en Web Worker con `opfs-sahpool` + abstracción `SqlExecutor`
- **Elección**: Encapsular el acceso SQL tras una interfaz asíncrona mínima `SqlExecutor` (`exec`, `query`, `transaction`, `isPersistent`, `close`).
  - En **navegador**: corre `@sqlite.org/sqlite-wasm` en un Web Worker dedicado (`sqliteWorker.ts`) usando `installOpfsSAHPoolVfs` (`/huch-app.sqlite3`), con respaldo automático a `:memory:` si OPFS no está disponible (informando `isPersistent = false`).
  - En **tests TDD (Vitest / Node 24)**: `createInMemorySqliteExecutor()` utiliza la exportación Node de `@sqlite.org/sqlite-wasm` en memoria.
- **Alternativas consideradas**:
  - *OPFS por defecto con `SharedArrayBuffer`*: descartado porque exige cabeceras `COOP: same-origin` y `COEP: require-corp`, lo que entra en conflicto con flujos OAuth de Google Drive en el Slice 5.
  - *IndexedDB (Dexie)*: descartado porque la arquitectura elegida requiere SQLite relacional real para consultas de agregación de categorías/presupuestos y compatibilidad con snapshots SQLite.
- **Integración con Vite**: Excluir `@sqlite.org/sqlite-wasm` de `optimizeDeps` en `vite.config.ts` para preservar la resolución de `sqlite3.wasm` en dev y build; el precaché `**/*.{...,wasm}` de `vite-plugin-pwa` ya lo incluye offline.

### 2. Migraciones versionadas idempotentes y esquema inicial `001_household_and_users`
- **Elección**: Ejecutor `runMigrations(db)` que activa `PRAGMA foreign_keys = ON`, asegura la tabla `schema_migrations(version, name, applied_at)` y aplica cada migración pendiente dentro de una transacción.
- **Tablas en migración `001`**:
  ```sql
  CREATE TABLE household (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    currency TEXT NOT NULL,
    kdf_salt TEXT NOT NULL,
    kdf_iterations INTEGER NOT NULL,
    key_check_ciphertext TEXT NOT NULL,
    key_check_iv TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    household_id TEXT NOT NULL REFERENCES household(id),
    name TEXT NOT NULL,
    pin_hash TEXT NOT NULL,
    pin_salt TEXT NOT NULL,
    pin_iterations INTEGER NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    revision INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  ```
- **Razón**: `is_active` implementa baja lógica para no romper la referencia `created_by_user_id` de movimientos históricos en el Slice 3.

### 3. Web Crypto API (`crypto.subtle`) para clave maestra y PINs
- **Clave maestra del hogar (`masterKey.ts`)**:
  - Derivación `PBKDF2-HMAC-SHA256` (210 000 iteraciones en producción, sal aleatoria de 16 bytes) -> clave `AES-256-GCM`.
  - Testigo verificador: cifra la cadena canónica `'huch-household-key-v1'` con IV aleatorio de 12 bytes. Para validar una clave maestra, se deriva y se intenta descifrar el testigo (el tag GCM garantiza detección íntegra de clave incorrecta).
- **PIN de miembro (`pinHash.ts`)**:
  - Formato estricto `^\d{4,6}$`.
  - Derivación `PBKDF2-HMAC-SHA256` (100 000 iteraciones en producción, sal aleatoria de 16 bytes por usuario, salida de 32 bytes en Base64) y comparación en tiempo constante byte a byte.
- **Testabilidad**: Ambos módulos aceptan un parámetro opcional de iteraciones para que los tests unitarios ejerciten Web Crypto real en milisegundos sin penalizar la suite TDD.

### 4. Flujo de pantallas y arquitectura de módulos
```
  src/
  |-- infrastructure/
  |     |-- crypto/          (masterKey.ts, pinHash.ts + tests)
  |     +-- db/              (types.ts, migrations.ts, sqliteMemory.ts,
  |                           sqliteWorker.ts, sqliteClient.ts + tests)
  |-- features/
  |     |-- household/       (householdRepository.ts, householdService.ts,
  |     |                     HouseholdSetupForm.tsx, HouseholdSettingsCard.tsx + tests)
  |     +-- auth/            (memberRepository.ts, memberService.ts,
  |                           PinLoginView.tsx, MembersPanel.tsx + tests)
  +-- app/                   (App.tsx: loading -> onboarding -> locked -> unlocked)
```
- `App` recibe opcionalmente los servicios de aplicación por inyección de dependencias (`AppServices`), usando en producción el cliente SQLite Worker (`main.tsx`) y en tests de integración el ejecutor SQLite real en memoria.
- El acceso por PIN usa **selección de perfil activo + entrada de PIN** (evita filtrar qué PIN pertenece a otro miembro y facilita el uso en dispositivos compartidos como un PC Windows).

## Risks / Trade-offs

- **[Velocidad de PBKDF2 en móviles Android de gama baja]** → 100 000 iteraciones para PIN (~40–80 ms en Web Crypto nativo) y 210 000 para clave maestra (solo al crear hogar o vincular dispositivo) ofrecen equilibrio sólido entre seguridad y fluidez; las operaciones asíncronas muestran estado de carga en el botón para evitar dobles envíos.
- **[Limitación de `opfs-sahpool` con múltiples pestañas simultáneas]** → `opfs-sahpool` usa handles exclusivos por origen; abrir dos pestañas a la vez puede fallar al adquirir el pool en la segunda pestaña. Mitigación: si la apertura de `opfs-sahpool` falla por bloqueo, capturar el error limpiamente y mostrar un mensaje claro o respaldo controlado sin corromper la BD.
- **[Compatibilidad del paquete `@sqlite.org/sqlite-wasm` con Vite 8 y Workbox]** → Verificar explícitamente en el build de producción (`npm run build`) que `sqlite3.wasm` se copia/emite en `dist/` y queda registrado en el precaché del Service Worker.
- **[Compatibilidad de tests de `App.test.tsx` existentes]** → Al evolucionar `App.tsx` del shell estático del Slice 0 al flujo con estado `loading -> onboarding -> locked -> unlocked`, los tests existentes en `src/app/App.test.tsx` deben seguir validando los requisitos vigentes de `pwa-offline-shell` (cabecera `banner`, `main`, título `Hucha` e indicador reactivo online/offline).

## Migration Plan

1. Crear el Issue en GitHub para el Slice 1 (`household-pin-auth`) y abrir la rama `feature/household-pin-auth` desde `develop`.
2. Implementar capa por capa con TDD estricto (Web Crypto -> SQLite/migraciones -> repositorios/servicios de hogar y miembros -> UI de onboarding, acceso PIN y gestión de miembros -> integración Worker OPFS + build PWA).
3. Abrir PR hacia `develop` con `Closes #<n>` y verificar CI en verde (`typecheck`, `test`, `build`).
4. Tras el merge en `develop` (que cerrará el Issue automáticamente), archivar el cambio en una rama `chore/archive-household-pin-auth` con PR a `develop`.
