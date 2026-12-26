# Design: accounts-and-categories

## Context

Ver `proposal.md` para la motivación y alcance de este Slice 2. El proyecto ya dispone de SQLite WASM local con migraciones versionadas (`001_household_and_users`), configuración del hogar (nombre, moneda única, testigo de clave maestra) y autenticación por perfil + PIN (`AppServices` en `src/app/appServices.ts`).

Este bloque añade las dos entidades maestras que articulan el resto de la economía doméstica: **cuentas** (con aislamiento estricto de visibilidad para cuentas personales bajo el modelo *hogar de confianza*) y **categorías** (árbol compartido de 2 niveles con regla de agregación padre -> hijas).

## Goals / Non-Goals

**Goals:**
- Incorporar la migración `002_accounts_and_categories` de forma retrocompatible sobre bases de datos existentes de Slice 1.
- Representar todos los importes monetarios como enteros en céntimos (`*_cents`) para evitar errores de redondeo IEEE 754 en sumas y saldos futuros.
- Aplicar el aislamiento de cuentas personales desde la capa de repositorio/servicio (no solo en la UI), exigiendo siempre `viewerUserId` en consultas y mutaciones.
- Garantizar la invariante de árbol de categorías de máximo 2 niveles y coherencia de `kind` (`expense` / `income`), junto con un catálogo inicial editable e idempotente.
- Estructurar la sesión autenticada de `App.tsx` con navegación por pestañas (`Cuentas`, `Categorías`, `Hogar`) preparada para crecer en los Slices 3–7.

**Non-Goals:**
- No se calculan todavía saldos dinámicos a partir de movimientos (solo se gestiona `initial_balance_cents`; el saldo corriente se añadirá en el Slice 3).
- No se añade todavía `op_log` ni sincronización con Google Drive (Slice 5), aunque todas las tablas incluyen `id` UUID, `revision`, `created_at` y `updated_at`.
- No se permiten categorías de 3 o más niveles ni cuentas personales visibles por terceros.

## Decisions

### 1. Esquema SQLite en migración `002_accounts_and_categories`
```sql
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES household(id),
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('checking', 'savings', 'cash', 'card')),
  visibility TEXT NOT NULL CHECK (visibility IN ('shared', 'personal')),
  owner_user_id TEXT REFERENCES users(id),
  initial_balance_cents INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    (visibility = 'shared' AND owner_user_id IS NULL) OR
    (visibility = 'personal' AND owner_user_id IS NOT NULL)
  )
);

CREATE INDEX idx_accounts_household_visibility
  ON accounts(household_id, visibility, owner_user_id);

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES household(id),
  parent_id TEXT REFERENCES categories(id),
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
  is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_categories_household_parent
  ON categories(household_id, parent_id);
```
- **Razón**: La restricción `CHECK` en `accounts` garantiza a nivel de motor SQLite que ninguna cuenta compartida tenga propietario ni ninguna cuenta personal quede huérfana. El uso de `is_archived` (baja lógica) asegura que futuros movimientos/presupuestos nunca pierdan integridad referencial.

### 2. Utilidades monetarias en céntimos (`src/shared/money/money.ts`)
- **Elección**: `parseAmountToCents(raw: string)` normaliza coma o punto decimal (`1234,50` o `1234.50`), valida hasta 2 decimales (aceptando valores negativos para saldos iniciales de tarjetas o descubiertos) y convierte exactamente a entero sin operaciones en coma flotante imprecisas; `formatCents(cents, currency)` usa `Intl.NumberFormat('es-ES', { style: 'currency', currency })`.
- **Alternativas consideradas**: Guardar `REAL` en SQLite (descartado por imprecisión en sumas acumuladas) o añadir `decimal.js` (innecesario al ser moneda única con precisión de céntimos).

### 3. Aislamiento estricto por `viewerUserId` en `accountService`
- **Elección**: Cada método de `accountService` exige `viewerUserId`:
  - `listVisibleAccounts` filtra en SQL `WHERE household_id = ? AND (visibility = 'shared' OR owner_user_id = ?)`.
  - `updateAccount`, `archiveAccount` y `restoreAccount` comprueban que la cuenta pertenezca al hogar y sea compartida o propiedad de `viewerUserId`; si es una cuenta personal de otro miembro lanzan un error neutro (`'La cuenta no existe o no tienes acceso.'`) sin filtrar información.
  - Al cambiar de usuario con el botón **Cambiar usuario**, `App.tsx` limpia el estado en memoria de cuentas visibles antes de desbloquear el siguiente perfil, evitando fugas visuales transitorias.

### 4. Árbol de categorías de 2 niveles, semillas editables y `expandCategoryIds`
- **Semillas iniciales (`defaultCategories.ts`)**: `ensureDefaultCategories(householdId)` comprueba si el hogar tiene `0` categorías y, en una sola transacción atómica, inserta un catálogo doméstico base en español:
  - *Gastos (`expense`)*: **Casa** (Alquiler / Hipoteca, Electricidad, Agua, Telecomunicaciones, Comunidad y seguros), **Alimentación** (Supermercado, Restaurantes y cafés), **Transporte** (Combustible, Transporte público, Mantenimiento y seguro), **Salud y bienestar** (Farmacia, Consultas médicas), **Ocio y personal** (Suscripciones, Compras, Ocio y viajes).
  - *Ingresos (`income`)*: **Ingresos** (Nómina, Otros ingresos).
- **Límite de 2 niveles**: Al crear una subcategoría con `parentId`, se verifica que la categoría padre exista en el mismo hogar, no esté archivada y tenga `parentId === null`. Si `parent.parentId !== null`, se rechaza explícitamente.
- **Archivado / restauración coherente**: Archivar un padre marca `is_archived = 1` en el padre y en sus subcategorías en una transacción; restaurar una subcategoría cuyo padre está archivado restaura también su padre para evitar subcategorías activas bajo padres archivados.
- **Expansión jerárquica (`expandCategoryIds`)**: función pura que recibe el catálogo plano y una lista de `categoryIds` seleccionados y devuelve el conjunto deduplicado con cada ID más todas las subcategorías cuyo `parentId` esté en la selección (base directa para presupuestos en Slice 7 y filtros en Slice 3).

### 5. Navegación y módulos UI
```
  src/
  |-- shared/
  |     +-- money/             (money.ts + money.test.ts)
  |-- features/
  |     |-- accounts/          (accountRepository.ts, accountService.ts,
  |     |                       AccountsPanel.tsx + tests)
  |     +-- categories/        (categoryRepository.ts, defaultCategories.ts,
  |                             categoryService.ts, CategoriesPanel.tsx + tests)
  +-- app/                     (appServices.ts + App.tsx con tabs Cuentas / Categorias / Hogar)
```
- En la vista desbloqueada de `App.tsx`, se presenta una barra de pestañas (`role="tablist"`) con **Cuentas**, **Categorías** y **Hogar**. Al cambiar de usuario se restablece el estado de sesión y las cuentas visibles se recargan filtradas para el nuevo perfil.

## Risks / Trade-offs

- **[Fuga transitoria de cuentas personales al cambiar de usuario]** → Al pulsar *Cambiar usuario*, `App.tsx` limpia simultáneamente `activeUser` y cualquier lista en memoria de cuentas antes de mostrar `PinLoginView`, y vuelve a consultar `listVisibleAccounts` tras autenticar el nuevo perfil.
- **[Duplicado de semillas si el usuario archiva todas las categorías]** → `ensureDefaultCategories` cuenta **todas** las filas (`COUNT(*)` sin filtrar `is_archived`), por lo que archivar categorías nunca provoca que se vuelvan a regenerar las semillas iniciales.
- **[Impacto en `App.test.tsx` existente]** → Al mover `HouseholdSettingsCard` y `MembersPanel` a la pestaña `Hogar`, la prueba de integración en `App.test.tsx` navegará a la pestaña `Hogar` para gestionar miembros y añadirá un escenario completo que comprueba la invisibilidad real de cuentas personales al cambiar de usuario y la visibilidad compartida del árbol de categorías.

## Migration Plan

1. Crear el Issue en GitHub para el Slice 2 (`accounts-and-categories`) y abrir `feature/accounts-and-categories` desde `develop`.
2. Implementar siguiendo TDD estricto: utilidades monetarias -> migración `002` -> repositorios/servicios de cuentas y categorías -> componentes `AccountsPanel` y `CategoriesPanel` -> integración con pestañas en `App.tsx`.
3. Abrir PR hacia `develop` con `Closes #<n>` y confirmar CI en verde.
4. Tras el merge en `develop`, archivar el cambio en `chore/archive-accounts-and-categories` con PR hacia `develop`.
