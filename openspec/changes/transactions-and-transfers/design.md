# Design: transactions-and-transfers

## Context

Ver `proposal.md` para la motivación y límites del Slice 3. El repositorio ya cuenta con SQLite WASM local y migraciones `001` y `002` (`household`, `users`, `accounts`, `categories`), utilidades monetarias en céntimos (`src/shared/money/money.ts`), aislamiento estricto por `viewerUserId` en cuentas y la función pura `expandCategoryIds` en `src/features/categories/categoryService.ts`.

Este bloque introduce el libro mayor de movimientos (`transactions`) —la pieza central de la economía doméstica— preparando sus columnas (`id`, `is_deleted`, `revision`, `created_at`, `updated_at`) para el adjunto de tickets (Slice 4), sincronización cifrada por deltas (Slice 5), confirmación de planificados (Slice 6) y cálculo de presupuestos (Slice 7).

## Goals / Non-Goals

**Goals:**
- Añadir la migración `003_transactions` con restricciones `CHECK` estrictas y baja lógica (`is_deleted`) para compatibilidad futura con *tombstones* de sincronización.
- Garantizar la privacidad de cuentas personales desde el servicio/repositorio: ningún dato de cuenta personal ajena (ni nombre ni ID) se filtra jamás en listados ni en transferencias hacia cuentas compartidas.
- Reutilizar `expandCategoryIds` en el filtrado por categoría para aplicar de forma coherente la regla de agregación padre -> subcategorías.
- Calcular saldos actuales exactos en céntimos por cuenta mediante una consulta agregada SQL sobre movimientos activos (`is_deleted = 0`).
- Situar **Movimientos** como primera pestaña por defecto en `App.tsx` para agilizar el registro diario en Android y Windows.

**Non-Goals:**
- No se implementa aún el adjunto de fotos de tickets (`receipt_id` se añadirá en el Slice 4 mediante migración `004`).
- No se añaden movimientos futuros/planificados ni confirmaciones de pendientes (Slice 6).
- No se muestran aún barras de presupuesto ni alertas de límite (Slice 7).

## Decisions

### 1. Esquema SQLite en migración `003_transactions`
```sql
CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES household(id),
  type TEXT NOT NULL CHECK (type IN ('expense', 'income', 'transfer')),
  account_id TEXT NOT NULL REFERENCES accounts(id),
  counterpart_account_id TEXT REFERENCES accounts(id),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  category_id TEXT REFERENCES categories(id),
  transaction_date TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  recorded_at TEXT NOT NULL,
  is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    (type IN ('expense', 'income') AND counterpart_account_id IS NULL) OR
    (type = 'transfer' AND counterpart_account_id IS NOT NULL AND counterpart_account_id != account_id AND category_id IS NULL)
  )
);

CREATE INDEX idx_transactions_household_date
  ON transactions(household_id, is_deleted, transaction_date DESC, recorded_at DESC);
CREATE INDEX idx_transactions_account
  ON transactions(account_id, is_deleted);
CREATE INDEX idx_transactions_counterpart_account
  ON transactions(counterpart_account_id, is_deleted);
CREATE INDEX idx_transactions_category
  ON transactions(category_id, is_deleted);
```
- **Razón**: Guardar `amount_cents` siempre positivo (`> 0`) y determinar el signo por `type` + posición (`account_id` vs `counterpart_account_id`) evita ambigüedades de signo y facilita agregaciones SQL exactas.

### 2. Proyección segura `VisibleTransaction` y enmascaramiento de cuentas personales
- **Elección**: `listVisibleTransactions(householdId, viewerUserId, filters)` selecciona únicamente transacciones activas (`is_deleted = 0`) donde al menos una cuenta involucrada sea visible para `viewerUserId` (`visibility = 'shared' OR owner_user_id = viewerUserId`).
- Para cada fila proyectada hacia el cliente (`VisibleTransaction`):
  - Si `account` (origen o cuenta principal) es visible para `viewerUserId` -> expone `accountId` y `accountName`; si es personal ajena -> `accountId: null`, `accountName: 'Cuenta personal (privada)'`, `isAccountMasked: true`.
  - Si `counterpartAccount` (destino en transferencias) es visible para `viewerUserId` -> expone `counterpartAccountId` y `counterpartAccountName`; si es personal ajena -> `counterpartAccountId: null`, `counterpartAccountName: 'Cuenta personal (privada)'`, `isCounterpartMasked: true`.
  - Además expone `canMutate: boolean` (`true` solo cuando todas las cuentas involucradas son visibles para `viewerUserId`).
- **Seguridad en mutaciones (`updateTransaction`, `deleteTransaction`)**: Validan que la transacción exista, no esté eliminada y que **todas** sus cuentas actuales (y nuevas en caso de edición) sean visibles para `viewerUserId`; en caso contrario lanzan error neutro sin revelar cuentas ajenas.

### 3. Cálculo exacto de saldos por cuenta (`getVisibleAccountBalances`)
- **Elección**: Consulta agregada SQL por cuenta sobre `accounts` visibles para `viewerUserId`:
  - `income` en `account_id`: `+amount_cents`
  - `expense` en `account_id`: `-amount_cents`
  - `transfer` con `account_id = acc.id`: `-amount_cents`
  - `transfer` con `counterpart_account_id = acc.id`: `+amount_cents`
  - Todo sumado a `accounts.initial_balance_cents` filtrando `t.is_deleted = 0`.
- Devuelve `Record<string, number>` (`accountId -> currentBalanceCents`) reutilizado por `AccountsPanel` (mostrando saldo actual junto al saldo inicial cuando difieren) y por el resumen superior de `TransactionsPanel`.

### 4. Filtrado jerárquico por categoría y ordenación
- **Elección**: Cuando `filters.categoryId` está presente, `transactionService` obtiene las categorías del hogar y aplica `expandCategoryIds(allCategories, [filters.categoryId])`, filtrando en SQL con `category_id IN (...)`.
- El orden por defecto es `transaction_date DESC, recorded_at DESC` (los movimientos más recientes arriba).
- Para `transaction_date` se valida formato `YYYY-MM-DD` (por defecto la fecha local actual en el formulario).

### 5. UI y navegación en `App.tsx`
```
  src/
  |-- features/
  |     |-- accounts/
  |     |     +-- AccountsPanel.tsx      (muestra saldo actual + saldo inicial)
  |     +-- transactions/
  |           |-- transactionRepository.ts
  |           |-- transactionService.ts
  |           |-- transactionService.test.ts
  |           |-- TransactionsPanel.tsx
  |           +-- TransactionsPanel.test.tsx
  +-- app/
        |-- appServices.ts               (expone transactionService)
        +-- App.tsx                      (tabs: Movimientos | Cuentas | Categorias | Hogar)
```
- En `TransactionsPanel`:
  - Selector claro de tipo (`Gasto`, `Ingreso`, `Transferencia`) que adapta dinámicamente los campos (en `Transferencia` muestra `Cuenta origen` y `Cuenta destino` sin selector de categoría; en `Gasto`/`Ingreso` filtra el desplegable de categorías agrupadas padre -> subcategorías según el tipo).
  - Barra de filtros compacta (cuenta, tipo, categoría/subcategoría, desde/hasta).
  - Tarjetas de movimientos mostrando importe con signo y color semántico, cuenta(s) (con etiqueta neutra si hay cuenta personal enmascarada), categoría (`Padre · Subcategoría`), fecha del movimiento y pie discreto de autoría (`Registrado por Ana · <fecha/hora>`), más acciones de editar y eliminar solo cuando `canMutate === true`.

## Risks / Trade-offs

- **[Edición de tipo de movimiento]** → Al editar un movimiento existente se permite cambiar cuenta(s), importe, fecha, categoría y descripción manteniendo su `type` original (`expense`, `income` o `transfer`) para evitar estados inconsistentes en formularios móviles; si alguien se equivocó de tipo, elimina y crea el movimiento correcto en 2 toques.
- **[Impacto en `App.test.tsx` existente]** → Al establecer **Movimientos** como primera pestaña por defecto tras iniciar sesión, el test de integración en `App.test.tsx` navegará a la pestaña `Cuentas` al crear las cuentas y añadirá el flujo completo de registro de gastos/transferencias con verificación de saldos y enmascaramiento de origen personal al cambiar de usuario.

## Migration Plan

1. Crear el Issue en GitHub para el Slice 3 (`transactions-and-transfers`) y abrir `feature/transactions-and-transfers` desde `develop`.
2. Implementar con TDD estricto: migración `003` -> repositorio y servicio de transacciones + saldos -> `TransactionsPanel` y actualización de `AccountsPanel` -> integración en `appServices.ts` y `App.tsx`.
3. Abrir PR hacia `develop` con `Closes #<n>` y confirmar CI en verde.
4. Tras el merge en `develop`, archivar en `chore/archive-transactions-and-transfers` con PR hacia `develop`.
