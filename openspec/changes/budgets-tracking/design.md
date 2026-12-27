# Design

## Context

HuchApp ya dispone de cuentas compartidas/personales (`accounts`), árbol compartido de categorías de 2 niveles con `expandCategoryIds` (`src/features/categories/categoryService.ts`), movimientos activos con baja lógica (`transactions`) y utilidades de fechas ISO UTC (`src/features/scheduled/scheduleCalculator.ts`). Véase `proposal.md` para la motivación y alcance de este slice.

## Goals / Non-Goals

**Goals:**
- Modelar presupuestos N:M con cuentas y categorías (`006_budgets`) preparados para sincronización futura (`id`, `revision`, `is_deleted`, `created_at`, `updated_at`).
- Reutilizar `expandCategoryIds` para garantizar herencia padre → subcategorías sin doble cómputo.
- Resolver periodos de presupuesto con aritmética pura UTC sin problemas de husos horarios.
- Derivar y mantener automáticamente la visibilidad (`shared` vs `personal`) tanto al crear como al editar un presupuesto.

**Non-Goals:**
- Sincronización remota en Google Drive (siguiente y último slice `encrypted-drive-sync`).
- Arrastre de saldo no gastado (*rollover*) o alertas push.

## Decisions

### 1. Esquema SQLite — Migración `006_budgets`

**Decisión**: añadir las tablas `budgets`, `budget_accounts` y `budget_categories` con restricciones `CHECK` explícitas (incluyendo `IS NOT NULL` para evitar la lógica trivaluada de SQL):

```sql
CREATE TABLE budgets (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES household(id),
  name TEXT NOT NULL,
  limit_cents INTEGER NOT NULL CHECK (limit_cents > 0),
  period_type TEXT NOT NULL CHECK (
    period_type IN ('weekly', 'biweekly', 'monthly', 'yearly', 'custom')
  ),
  start_date TEXT NOT NULL,
  end_date TEXT,
  visibility TEXT NOT NULL CHECK (visibility IN ('shared', 'personal')),
  owner_user_id TEXT REFERENCES users(id),
  is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    (visibility = 'shared' AND owner_user_id IS NULL) OR
    (visibility = 'personal' AND owner_user_id IS NOT NULL)
  ),
  CHECK (
    (period_type != 'custom') OR
    (end_date IS NOT NULL AND end_date >= start_date)
  )
);

CREATE INDEX idx_budgets_household_visibility
  ON budgets(household_id, is_deleted, visibility, owner_user_id);

CREATE TABLE budget_accounts (
  budget_id TEXT NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  PRIMARY KEY (budget_id, account_id)
);

CREATE TABLE budget_categories (
  budget_id TEXT NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES categories(id),
  PRIMARY KEY (budget_id, category_id)
);
```

- **Alternativa considerada**: almacenar `account_ids` y `category_ids` como arrays JSON dentro de `budgets`. Descartado porque se pierden claves foráneas reales (`REFERENCES accounts(id)` / `REFERENCES categories(id)`) y la integridad referencial que mantiene SQLite en el resto del esquema.

### 2. Resolución pura de periodos (`budgetPeriod.ts`)

**Decisión**: implementar `resolveBudgetPeriod(periodType, startDate, endDate, referenceDate)` usando `parseIsoDate` y `addDaysIso` en UTC:
- `weekly`: calcula el lunes de la semana de `referenceDate` (`offset = (utcDay + 6) % 7`, `periodStart = addDaysIso(referenceDate, -offset)`, `periodEnd = addDaysIso(periodStart, 6)`).
- `biweekly`: calcula ciclos contiguos de 14 días anclados en `startDate`:
  - `diffDays = floor((utc(referenceDate) - utc(startDate)) / 86400000)`.
  - `cycleIndex = diffDays >= 0 ? Math.floor(diffDays / 14) : 0` (si la fecha de referencia es anterior al inicio, muestra el primer ciclo `[startDate, startDate + 13d]`).
  - `periodStart = addDaysIso(startDate, cycleIndex * 14)`, `periodEnd = addDaysIso(periodStart, 13)`.
- `monthly`: `YYYY-MM-01` hasta el último día real del mes de `referenceDate` (`new Date(Date.UTC(year, month, 0)).getUTCDate()`).
- `yearly`: `YYYY-01-01` hasta `YYYY-12-31` del año de `referenceDate`.
- `custom`: exactamente `[startDate, endDate]`.

### 3. Cálculo de gasto ejecutado y herencia jerárquica sin doble cómputo

**Decisión**:
- Cargar una sola vez el catálogo de categorías del hogar (`listCategoryRecords(db, householdId, true)`).
- Para cada presupuesto visible:
  1. Expandir `budget.categoryIds` mediante `expandCategoryIds(allCategories, budget.categoryIds)` → produce un `Set<string>` deduplicado con todas las categorías seleccionadas y todas las subcategorías hijas de cualquier categoría padre seleccionada.
  2. Ejecutar una consulta agregada SQL sobre `transactions`:
     ```sql
     SELECT COALESCE(SUM(amount_cents), 0) AS spent_cents
     FROM transactions
     WHERE household_id = ?
       AND is_deleted = 0
       AND type = 'expense'
       AND account_id IN (...)
       AND category_id IN (...)
       AND transaction_date >= ?
       AND transaction_date <= ?
     ```
  3. Como cada fila de `transactions` satisface `IN (...)` una sola vez (independientemente de si el usuario seleccionó `"Casa"` y también `"Electricidad"`), el doble cómputo es matemáticamente imposible.
- Estado de seguimiento:
  - `remainingCents = limitCents - spentCents`
  - `percentUsed = Math.round((spentCents / limitCents) * 100)`
  - `status`: `'exceeded'` si `spentCents > limitCents`, `'warning'` si `spentCents * 100 >= limitCents * 80`, si no `'ok'`.

### 4. Visibilidad automática en alta y edición

**Decisión**:
- Al crear o editar un presupuesto, `budgetService` deduplica `accountIds` y valida cada cuenta con `findVisibleAccountById(db, accountId, actorUserId)`.
- Si alguna cuenta no existe, no es visible para `actorUserId`, pertenece a otro hogar o está archivada (en creación), rechaza la operación.
- Si al menos una cuenta seleccionada tiene `visibility === 'personal'`, entonces `visibility = 'personal'` y `ownerUserId = actorUserId`; si todas son `shared`, entonces `visibility = 'shared'` y `ownerUserId = null`.
- Al editar, se reevalúa la visibilidad y se reemplazan atómicamente `budget_accounts` y `budget_categories` dentro de `db.transaction`, incrementando `revision` en `budgets`.

### 5. Integración en UI (`BudgetsPanel.tsx` + pestaña `Presupuestos` en `App.tsx`)

- La barra de navegación de `App.tsx` añade la pestaña **Presupuestos** tras **Pendientes** (`Movimientos`, `Pendientes`, `Presupuestos`, `Cuentas`, `Categorías`, `Hogar`).
- `BudgetsPanel.tsx` incluye:
  - Selector de fecha de referencia (`Hoy` / input `type="date"`) para inspeccionar el estado de los presupuestos en cualquier mes/semana/año.
  - Tarjetas de seguimiento con barra de progreso coloreada (`teal` ok, `amber` aviso ≥ 80%, `rose` superado), etiqueta `Compartido` / `Personal`, rango `[periodStart → periodEnd]`, chips de cuentas y categorías, importe gastado/límite/restante y botones `Editar` / `Eliminar`.
  - Formulario de alta y edición con checkboxes multi-selección para cuentas activas (mostrando si son compartidas o personales) y árbol de categorías de gasto (indicando que marcar una categoría padre engloba sus subcategorías).

## Risks / Trade-offs

- **[Cambiar todas las cuentas de un presupuesto personal a solo compartidas al editarlo]** → Reevaluar automáticamente la visibilidad hace que pase a `shared` de forma predecible; en la UI se muestra claramente la insignia `Personal` / `Compartido` resultante.
- **[Cuenta asociada archivada después de crear el presupuesto]** → El presupuesto sigue computando los gastos históricos de esa cuenta en su periodo sin romperse; al editar el presupuesto el usuario puede ajustar sus cuentas.

## Migration Plan

- La migración `006_budgets` es estrictamente aditiva (`budgets`, `budget_accounts`, `budget_categories`) y se aplica automáticamente mediante `runMigrations` al arrancar la app.
