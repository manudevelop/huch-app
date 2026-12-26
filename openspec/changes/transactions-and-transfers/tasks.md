# Tasks: transactions-and-transfers

## 1. Git Flow y migración SQLite `003_transactions` (TDD)

- [x] 1.1 Crear el Issue en GitHub para el Slice 3 (`transactions-and-transfers`) y abrir la rama `feature/transactions-and-transfers` desde `develop` (verificar con `gh issue view` y `git branch --show-current` igual a `feature/transactions-and-transfers`).
- [x] 1.2 **TDD Rojo -> Verde -> Refactor** para la migración `003_transactions`: ampliar `src/infrastructure/db/migrations.test.ts` verificando la tabla `transactions`, sus índices, la actualización incremental desde versión 2 y las restricciones `CHECK` (`amount_cents > 0`, transferencia con cuentas distintas y sin categoría, gasto/ingreso sin contrapartida); confirmar fallo en rojo, añadir la migración en `src/infrastructure/db/migrations.ts` y verificar `npm test`.

## 2. Dominio, repositorio y cálculo de saldos (TDD)

- [x] 2.1 **TDD Rojo -> Verde -> Refactor** para `transactionService` y `transactionRepository`: escribir pruebas sobre SQLite real en memoria en `src/features/transactions/transactionService.test.ts` cubriendo creación de gastos, ingresos y transferencias (con doble fecha y autoría automática), validaciones (importe positivo, categoría coherente, cuentas distintas en transferencias), aislamiento total de gastos personales ajenos, enmascaramiento de cuenta personal ajena en transferencias hacia cuentas compartidas, filtrado jerárquico por categoría padre -> subcategorías, edición, baja lógica (`is_deleted = 1`), bloqueo de mutación sobre transferencias con cuenta personal ajena y cálculo exacto de saldos por cuenta (`getVisibleAccountBalances`); confirmar fallo en rojo, implementar `transactionRepository.ts` y `transactionService.ts`, y verificar `npm test`.

## 3. Interfaz mobile-first e integración en App (TDD)

- [x] 3.1 **TDD Rojo -> Verde -> Refactor** para `TransactionsPanel` y saldos en `AccountsPanel`: escribir pruebas de componente en `src/features/transactions/TransactionsPanel.test.tsx` (alta de gasto/ingreso/transferencia, filtros por cuenta/tipo/categoría/fechas, visualización de autoría/doble fecha, edición, eliminación y renderizado enmascarado sin botones de edición cuando `canMutate === false`) y ampliar `src/features/accounts/AccountsPanel.test.tsx` verificando que muestra el saldo actual calculado; confirmar fallo en rojo, implementar `TransactionsPanel.tsx` y actualizar `AccountsPanel.tsx`, y verificar `npm test`.
- [x] 3.2 **TDD Rojo -> Verde -> Refactor** para la integración en `appServices.ts` y `App.tsx` (pestañas `Movimientos`, `Cuentas`, `Categorías`, `Hogar`): ampliar `src/app/App.test.tsx` con el flujo completo sobre SQLite real en memoria donde el usuario A registra un gasto en cuenta compartida, un gasto en cuenta personal y una transferencia de su cuenta personal a la compartida, cambia de usuario a B con PIN y confirma que B ve el saldo actualizado de la compartida, ve la transferencia con origen enmascarado (sin revelar el nombre de la cuenta personal de A), no ve el gasto personal de A y puede filtrar por categoría padre (`Casa`) obteniendo subcategorías; implementar la integración en `src/app/appServices.ts` y `src/app/App.tsx`, y verificar `npm test`, `npm run typecheck` y `npm run build`.

## 4. Entrega por Pull Request y verificación CI

- [ ] 4.1 Hacer commit y push en `feature/transactions-and-transfers`, abrir la Pull Request hacia `develop` enlazando el Issue del Slice 3 (`Closes #<n>`), y verificar mediante `gh pr checks` que el pipeline de CI (`typecheck`, `test`, `build`) finaliza en verde.

## Workflow follow-up

- Revisar y fusionar la PR en `develop` (el cierre del Issue se realizará automáticamente al ser `develop` la rama por defecto).
- Archivar el cambio `transactions-and-transfers` con `/openspec-archive-change` sobre una rama `chore/archive-transactions-and-transfers` entregada mediante PR hacia `develop` (actualizando la tabla de estado en `README.md`).
