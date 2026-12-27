# Proposal

## Why

Los miembros del hogar necesitan fijar límites de gasto para controlar áreas clave de la economía doméstica (por ejemplo, gastos de `"Casa"` englobando alquiler, electricidad y telecomunicaciones, o presupuestos compartidos entre varias cuentas) y visualizar en tiempo real cuánto llevan gastado, cuánto les queda y cuándo se acercan o superan el límite. Implementar ahora los presupuestos cierra por completo el modelo de dominio local de HuchApp antes de abordar la sincronización cifrada en Google Drive en el último slice.

## What Changes

- **Migración SQLite `006_budgets`**:
  - Tabla `budgets` (`id`, `household_id`, `name`, `limit_cents > 0`, `period_type IN ('weekly', 'biweekly', 'monthly', 'yearly', 'custom')`, `start_date`, `end_date`, `visibility IN ('shared', 'personal')`, `owner_user_id`, `is_deleted`, `revision`, `created_at`, `updated_at`) con restricciones `CHECK` para coherencia de visibilidad/propietario y fechas del periodo `custom`.
  - Tablas puente `budget_accounts(budget_id, account_id)` y `budget_categories(budget_id, category_id)` para asociar 1..N cuentas y 1..N categorías de gasto por presupuesto.
- **Motor de periodos y agregación jerárquica sin doble cómputo**:
  - Resolución determinista en UTC del rango `[periodStart, periodEnd]` activo para una fecha de referencia según `weekly` (lunes–domingo), `biweekly` (ciclos de 14 días anclados en `start_date`), `monthly` (mes calendario), `yearly` (año calendario) y `custom` (rango fijo `[start_date, end_date]`).
  - Cálculo exacto en céntimos del gasto ejecutado sumando únicamente movimientos activos (`is_deleted = 0`) de tipo `expense` en las cuentas del presupuesto y en el conjunto expandido y deduplicado de categorías (`expandCategoryIds`), garantizando que seleccionar una categoría padre englobe automáticamente todas sus subcategorías sin contarlas dos veces aunque también se seleccione una hija.
  - Estado de seguimiento (`ok` < 80%, `warning` ≥ 80% y ≤ 100%, `exceeded` > 100%), importe restante y porcentaje consumido.
- **Visibilidad automática de privacidad**:
  - Si todas las cuentas asociadas a un presupuesto son compartidas, el presupuesto es compartido para todo el hogar.
  - Si incluye al menos una cuenta personal, el presupuesto pasa automáticamente a ser privado (`visibility = 'personal'`, `owner_user_id = propietario`) y queda completamente oculto e inaccesible para el resto de convivientes.
- **Interfaz de usuario — Pestaña `Presupuestos`**:
  - Nueva pestaña **Presupuestos** en la navegación principal de HuchApp.
  - Tarjetas de seguimiento con barra de progreso, estado visual (normal / aviso ≥ 80% / superado), cuentas y categorías cubiertas, selector de fecha de referencia para consultar periodos anteriores o actuales, y formulario completo para crear, editar y eliminar lógicamente presupuestos con selección múltiple de cuentas y categorías de gasto.

### Fuera de alcance (Out of Scope)

- Sincronización remota en Google Drive de presupuestos y resolución de conflictos (corresponde al último slice `encrypted-drive-sync`).
- Presupuestos con arrastre automático de saldo sobrante al periodo siguiente (*rollover*).
- Alertas push del sistema operativo o correos al superar un umbral.
- Presupuestos de objetivos de ingresos o ahorro (este slice cubre presupuestos de gasto conforme al requisito del usuario).

## Capabilities

### New Capabilities
- `budgets-tracking`: Creación, edición, eliminación lógica y seguimiento en tiempo real de presupuestos de gasto asociados a 1..N cuentas y 1..N categorías (con herencia automática de categoría padre a subcategorías sin doble cómputo), soporte de periodos `weekly`, `biweekly`, `monthly`, `yearly` y `custom`, e inferencia automática de visibilidad compartida/privada según las cuentas incluidas.

### Modified Capabilities
<!-- Ninguna capacidad existente cambia sus requisitos normativos en este slice. -->

## Impact

- **Base de datos**: `src/infrastructure/db/migrations.ts` (migración `006_budgets`).
- **Dominio y UI**: nuevo módulo `src/features/budgets/` (`budgetPeriod.ts`, `budgetRepository.ts`, `budgetService.ts`, `BudgetsPanel.tsx`), reutilizando `expandCategoryIds` de `src/features/categories/categoryService.ts`, `parseIsoDate`/`addDaysIso` de `src/features/scheduled/scheduleCalculator.ts`, e integración en `src/app/appServices.ts` y `src/app/App.tsx`.
- **Dependencias**: sin nuevas librerías externas.
