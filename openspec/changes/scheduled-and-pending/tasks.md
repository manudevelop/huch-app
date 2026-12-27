# Tasks

## 1. Git Flow y preparación del slice

- [x] 1.1 Crear la GitHub Issue para `scheduled-and-pending` en `manudevelop/huch-app` y crear la rama `feature/scheduled-and-pending` desde `develop` actualizado; verificar con `git branch --show-current` y el número de issue registrado.

## 2. UUIDv5 determinista y motor de calendario (TDD)

- [x] 2.1 Escribir tests unitarios (RED) en `src/infrastructure/crypto/uuidv5.test.ts` validando vectores RFC 4122 (namespace DNS `python.org` y `www.example.com`), formato de versión 5 y variante RFC 4122, determinismo y unicidad de `computeOccurrenceGuid(ruleId, occurrenceKey, accountId)`; implementar `src/infrastructure/crypto/uuidv5.ts` hasta pasar todos los tests (GREEN).
- [x] 2.2 Escribir tests unitarios (RED) en `src/features/scheduled/scheduleCalculator.test.ts` cubriendo periodos `once`, `weekly`, `biweekly`, `monthly` (incluyendo día 31 -> 28/29 feb -> 31 mar), `yearly` (29 feb bisiesto -> 28 feb), `custom` (días, semanas y meses), rango orientativo (`date_window_days`), ajuste de días hábiles (`none`, `next`, `previous` en sábado y domingo), `end_date`, `isOverdue` y cota de seguridad; implementar `src/features/scheduled/scheduleCalculator.ts` hasta pasar los tests (GREEN).

## 3. Migración SQLite `005_scheduled_transactions` (TDD)

- [x] 3.1 Extender `src/infrastructure/db/migrations.test.ts` (RED) verificando las tablas `scheduled_rules` y `scheduled_occurrences`, sus restricciones `CHECK` (`expected_amount_cents > 0`, `custom` requiere intervalo y unidad, `end_date >= start_date`, coherencia `status`/`transaction_id`) y la restricción `UNIQUE(scheduled_rule_id, occurrence_key)`; implementar la migración `005_scheduled_transactions` en `src/infrastructure/db/migrations.ts` y verificar con `npm test` (GREEN).

## 4. Repositorio, servicio de planificaciones/pendientes e integración (TDD)

- [x] 4.1 Escribir tests de integración con SQLite real y Web Crypto real (RED) en `src/features/scheduled/scheduledService.test.ts` cubriendo: alta/edición/pausa/reactivación/eliminación lógica de reglas sin autocontabilizar movimientos, validaciones de categoría e importes, listado de pendientes vencidos y próximos con `UUIDv5` determinista, confirmación manual ajustando importe/fecha/descripción y verificando que `transactions.id === scheduled_occurrences.id === occurrenceId` + actualización de saldo, rechazo de doble confirmación, omisión (`skipped`) sin crear movimiento, adjunto de ticket opcional al confirmar y privacidad estricta en cuentas personales ajenas (ocultas en reglas, pendientes, contador y mutaciones); implementar `src/features/scheduled/scheduledRepository.ts`, `src/features/scheduled/scheduledService.ts` y conectar `scheduledService` en `src/app/appServices.ts` hasta pasar todos los tests (GREEN).

## 5. Interfaz de usuario: pestaña Pendientes y gestión de planificaciones (TDD)

- [x] 5.1 Escribir tests de componente (RED) en `src/features/scheduled/ScheduledPanel.test.tsx` cubriendo: listado de pendientes con indicador `Vencido` y rango orientativo de fechas, filtro de horizonte, confirmación inline editando importe/fecha/descripción y adjuntando ticket (cámara/archivo), omisión de un pendiente, creación/edición/pausa/eliminación de reglas con campos condicionales para `custom` y selector de días hábiles; implementar `src/features/scheduled/ScheduledPanel.tsx` hasta pasar los tests (GREEN).
- [x] 5.2 Extender `src/app/App.test.tsx` (RED) verificando la nueva pestaña **Pendientes** con contador reactivo visible solo para el propietario en cuentas personales, el flujo completo crear regla -> confirmar pendiente ajustando importe -> reflejo inmediato en Movimientos y saldo de la cuenta -> cambio a otro usuario comprobando privacidad de pendientes personales; integrar `ScheduledPanel` y el contador en `src/app/App.tsx` hasta pasar los tests (GREEN).

## 6. Verificación integral y entrega por Pull Request

- [x] 6.1 Ejecutar `npm run typecheck`, `npm test` y `npm run build` asegurando cero errores y compilación PWA limpia con todos los tests verdes.
- [ ] 6.2 Hacer commit de los cambios en `feature/scheduled-and-pending`, subir la rama a `origin`, abrir la Pull Request hacia `develop` con `Closes #<issue>` y verificar con `gh pr checks` que GitHub Actions CI pase en verde.

## Workflow follow-up

- Tras la fusión de la PR en `develop`, archivar el cambio con `/openspec-archive-change` en una rama `chore/archive-scheduled-and-pending` actualizando también el orden y estado de la hoja de ruta en `README.md` y entregarlo por PR a `develop`.
