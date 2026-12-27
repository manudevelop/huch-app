# Tasks

## 1. Git Flow y preparación del slice

- [x] 1.1 Crear la GitHub Issue para `budgets-tracking` en `manudevelop/huch-app` y crear la rama `feature/budgets-tracking` desde `develop` actualizado; verificar con `git branch --show-current` y el número de issue registrado.

## 2. Resolución de periodos y migración SQLite `006_budgets` (TDD)

- [x] 2.1 Escribir tests unitarios (RED) en `src/features/budgets/budgetPeriod.test.ts` validando las ventanas `[periodStart, periodEnd]` para `weekly` (lunes–domingo incluyendo lunes y domingo en bordes), `biweekly` (ciclos de 14 días desde `start_date` y fecha anterior al inicio), `monthly` (mes de 28/29/30/31 días), `yearly` y `custom` (rango fijo); implementar `src/features/budgets/budgetPeriod.ts` hasta pasar todos los tests (GREEN).
- [x] 2.2 Extender `src/infrastructure/db/migrations.test.ts` (RED) verificando la creación de `budgets`, `budget_accounts` y `budget_categories`, sus restricciones `CHECK` (`limit_cents > 0`, coherencia `visibility`/`owner_user_id`, `custom` requiere `end_date >= start_date`) y claves primarias compuestas; implementar la migración `006_budgets` en `src/infrastructure/db/migrations.ts` y verificar con `npm test` (GREEN).

## 3. Repositorio y servicio de presupuestos con agregación jerárquica y privacidad (TDD)

- [x] 3.1 Escribir tests de integración con SQLite real (RED) en `src/features/budgets/budgetService.test.ts` cubriendo: creación/edición/baja lógica con 1..N cuentas y 1..N categorías de gasto, rechazo de límites <= 0 / listas vacías / categorías `income` / `custom` sin `endDate`, herencia de categoría padre a todas sus subcategorías sin doble cómputo aunque se seleccione padre e hija a la vez, exclusión de ingresos/transferencias/bajas lógicas/fechas fuera de periodo, cálculo de `spentCents`/`remainingCents`/`percentUsed`/`status` (`ok`, `warning`, `exceeded`), visibilidad automática (`shared` si solo compartidas; `personal` si incluye al menos una personal) y aislamiento estricto frente a otros convivientes; implementar `src/features/budgets/budgetRepository.ts`, `src/features/budgets/budgetService.ts` y conectar `budgetService` en `src/app/appServices.ts` hasta pasar todos los tests (GREEN).

## 4. Interfaz de usuario: pestaña Presupuestos y `BudgetsPanel` (TDD)

- [x] 4.1 Escribir tests de componente (RED) en `src/features/budgets/BudgetsPanel.test.tsx` cubriendo: tarjetas de progreso con estado `ok`/`warning`/`exceeded`, insignia `Compartido`/`Personal`, selector de fecha de referencia, creación de presupuesto con múltiples cuentas y categorías de gasto (incluyendo periodo `custom` con rango de fechas), edición y eliminación; implementar `src/features/budgets/BudgetsPanel.tsx` hasta pasar los tests (GREEN).
- [x] 4.2 Extender `src/app/App.test.tsx` (RED) verificando la nueva pestaña **Presupuestos**, el flujo completo crear presupuesto sobre `"Casa"` -> registrar gastos en subcategorías (`Electricidad`, `Alquiler`) -> comprobar progreso actualizado en tiempo real -> crear presupuesto con cuenta personal y verificar que otro conviviente no lo ve; integrar `BudgetsPanel` en `src/app/App.tsx` hasta pasar los tests (GREEN).

## 5. Verificación integral y entrega por Pull Request

- [x] 5.1 Ejecutar `npm run typecheck`, `npm test` y `npm run build` asegurando cero errores y compilación PWA limpia con todos los tests verdes.
- [x] 5.2 Hacer commit de los cambios en `feature/budgets-tracking`, subir la rama a `origin`, abrir la Pull Request hacia `develop` con `Closes #<issue>` y verificar con `gh pr checks` que GitHub Actions CI pase en verde.

## Workflow follow-up

- Tras la fusión de la PR en `develop`, archivar el cambio con `/openspec-archive-change` en una rama `chore/archive-budgets-tracking` actualizando también el estado del Slice 6 en `README.md` y entregarlo por PR a `develop`.
