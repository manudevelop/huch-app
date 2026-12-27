# Tasks

## 1. Git Flow inicial

- [x] 1.1 Crear la GitHub Issue para el slice `delete-confirmation` en el repositorio y verificar que queda abierta con su número asignado.
- [x] 1.2 Crear la rama `feature/delete-confirmation` desde `develop` actualizado (tras fusionar el archivado de `creation-modals-ui`) y verificar con `git status` que el árbol parte limpio.

## 2. Componente compartido `ConfirmDialog` (TDD)

- [x] 2.1 Escribir primero pruebas unitarias fallidas en `src/shared/ui/ConfirmDialog.test.tsx` cubriendo renderizado condicional (`isOpen`), atributos accesibles (`role="alertdialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`), foco inicial en `Cancelar`, cancelación mediante botón `Cancelar`, tecla `Escape` (con `stopPropagation`) y clic en backdrop, bloqueo de cierre y botones deshabilitados mientras `busy` está activo, renderizado de `warning` y `error` (`role="alert"`), y restauración del `overflow` del `body`; verificar estado RED con `npx vitest run src/shared/ui/ConfirmDialog.test.tsx`.
- [x] 2.2 Implementar `src/shared/ui/ConfirmDialog.tsx` con `z-[60]` hasta pasar todas las pruebas en GREEN con `npx vitest run src/shared/ui/ConfirmDialog.test.tsx`.

## 3. Confirmación en Movimientos y Visor de tickets (TDD)

- [x] 3.1 Actualizar y ampliar `src/features/receipts/ReceiptViewerModal.test.tsx` en TDD (RED) exigiendo que pulsar `Eliminar ticket` abra `ConfirmDialog` sin invocar `onDeleteReceipt` de inmediato, que cancelar cierre solo la confirmación manteniendo abierto el visor, que confirmar ejecute `onDeleteReceipt`, y que si falla muestre el error dentro del diálogo; implementar en `src/features/receipts/ReceiptViewerModal.tsx` y verificar GREEN con `npx vitest run src/features/receipts/ReceiptViewerModal.test.tsx`.
- [x] 3.2 Actualizar y ampliar `src/features/transactions/TransactionsPanel.test.tsx` en TDD (RED) exigiendo que pulsar `Eliminar` abra `ConfirmDialog` con concepto, importe y cuenta, que muestre aviso explícito de borrado en cascada cuando el movimiento tiene ticket adjunto, que cancelar no llame a `onDeleteTransaction`, que confirmar ejecute la eliminación y cierre el diálogo, y que si falla muestre el error en el diálogo; implementar en `src/features/transactions/TransactionsPanel.tsx` y verificar GREEN con `npx vitest run src/features/transactions/TransactionsPanel.test.tsx`.

## 4. Confirmación en Planificaciones, Presupuestos y Hogar (TDD)

- [x] 4.1 Actualizar y ampliar `src/features/scheduled/ScheduledPanel.test.tsx` en TDD (RED) cubriendo `ConfirmDialog` tanto al pulsar `Eliminar` en una regla planificada (aclarando que se conservan movimientos ya confirmados) como al pulsar `Omitir` en una ocurrencia pendiente (con nombre y fecha orientativa), verificando cancelación sin mutación, ejecución al confirmar, error en diálogo y que `Pausar`/`Reactivar` sigue siendo inmediato; implementar en `src/features/scheduled/ScheduledPanel.tsx` y verificar GREEN con `npx vitest run src/features/scheduled/ScheduledPanel.test.tsx`.
- [x] 4.2 Actualizar y ampliar `src/features/budgets/BudgetsPanel.test.tsx` en TDD (RED) exigiendo `ConfirmDialog` al pulsar `Eliminar` en un presupuesto (mostrando nombre y aclarando que los movimientos no se eliminan), cancelación sin mutación, confirmación y manejo de error; implementar en `src/features/budgets/BudgetsPanel.tsx` y verificar GREEN con `npx vitest run src/features/budgets/BudgetsPanel.test.tsx`.
- [x] 4.3 Actualizar y ampliar `src/features/auth/MembersPanel.test.tsx` en TDD (RED) exigiendo `ConfirmDialog` al pulsar `Desactivar` en un conviviente, diferenciando el aviso cuando el usuario intenta desactivarse a sí mismo (cierre de sesión inmediato), verificando cancelación sin mutación, confirmación y manejo de error; implementar en `src/features/auth/MembersPanel.tsx` y verificar GREEN con `npx vitest run src/features/auth/MembersPanel.test.tsx`.

## 5. Integración E2E, verificación de no regresión y validación completa

- [x] 5.1 Actualizar las pruebas de integración en `src/app/App.test.tsx` para confirmar dentro de los diálogos de confirmación en los flujos afectados y verificar explícitamente que las acciones recuperables (`Archivar` cuenta/categoría y `Pausar` planificación) siguen ejecutándose sin diálogo de confirmación; verificar GREEN con `npx vitest run src/app/App.test.tsx`.
- [x] 5.2 Ejecutar validación integral en local: `npm run typecheck`, `npm test`, `npm run build` y `openspec validate delete-confirmation --strict`, verificando 0 errores y 0 advertencias.

## 6. Entrega por Pull Request y CI

- [ ] 6.1 Hacer commit de los cambios en `feature/delete-confirmation`, subir la rama al remoto y abrir la Pull Request hacia `develop` vinculada con `Closes #<issue>` verificando que GitHub Actions CI pase en verde.

## Workflow follow-up

- Una vez aprobada y fusionada la PR a `develop`, archivar el cambio `delete-confirmation` y sincronizar la nueva spec `destructive-action-confirmation` en una rama `chore/archive-delete-confirmation` entregada mediante PR a `develop`.
- Actualizar la tabla de progreso en `README.md` durante el archivado.
