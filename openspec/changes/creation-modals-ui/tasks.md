# Tasks

## 1. Git Flow inicial

- [x] 1.1 Crear la GitHub Issue para el slice `creation-modals-ui` en el repositorio y verificar que queda abierta con su número asignado.
- [x] 1.2 Crear la rama `feature/creation-modals-ui` desde `develop` actualizado y verificar con `git status` que el árbol parte limpio.

## 2. Primitivos compartidos `Modal` y `MobileFab` (TDD)

- [x] 2.1 Escribir primero pruebas unitarias fallidas en `src/shared/ui/Modal.test.tsx` cubriendo renderizado condicional (`isOpen`), atributos accesibles (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`), cierre con botón `Cerrar`, tecla `Escape` y clic en el backdrop, bloqueo de cierre cuando `disableClose` está activo y restauración del `overflow` del `body`; verificar estado RED con `npx vitest run src/shared/ui/Modal.test.tsx`.
- [x] 2.2 Implementar `src/shared/ui/Modal.tsx` y `src/shared/ui/MobileFab.tsx` (con prueba unitaria `src/shared/ui/MobileFab.test.tsx` verificando `aria-label`, callback `onClick` y clase `sm:hidden`) hasta poner todos los tests en GREEN.

## 3. Modales de creación en Movimientos, Pendientes y Presupuestos (TDD)

- [x] 3.1 Actualizar y ampliar `src/features/transactions/TransactionsPanel.test.tsx` en TDD (RED) exigiendo que el formulario `Nuevo movimiento` no esté montado por defecto, que el botón `+ Añadir movimiento` y el FAB móvil abran la modal, que los errores de validación permanezcan dentro de la modal conservando datos, que guardar con éxito cierre la modal y limpie el formulario, y que sin cuentas activas el botón quede deshabilitado sin FAB; implementar el cambio en `src/features/transactions/TransactionsPanel.tsx` y verificar GREEN.
- [x] 3.2 Actualizar y ampliar `src/features/scheduled/ScheduledPanel.test.tsx` en TDD (RED) para encapsular `Nueva planificación` en `Modal` tras `+ Nueva planificación` y FAB móvil (incluyendo errores en modal, cierre automático al guardar y estado deshabilitado sin cuentas activas); implementar el cambio en `src/features/scheduled/ScheduledPanel.tsx` y verificar GREEN.
- [x] 3.3 Actualizar y ampliar `src/features/budgets/BudgetsPanel.test.tsx` en TDD (RED) para encapsular `Nuevo presupuesto` en `Modal` tras `+ Nuevo presupuesto` y FAB móvil (incluyendo errores en modal, cierre automático al guardar y estado deshabilitado sin cuentas activas); implementar el cambio en `src/features/budgets/BudgetsPanel.tsx` y verificar GREEN.

## 4. Modales de creación en Cuentas, Categorías y Hogar (TDD)

- [x] 4.1 Actualizar y ampliar `src/features/accounts/AccountsPanel.test.tsx` en TDD (RED) para encapsular `Nueva cuenta` en `Modal` tras `+ Nueva cuenta` y FAB móvil (con errores dentro de la modal y cierre automático al guardar); implementar el cambio en `src/features/accounts/AccountsPanel.tsx` y verificar GREEN.
- [x] 4.2 Actualizar y ampliar `src/features/categories/CategoriesPanel.test.tsx` en TDD (RED) para encapsular `Nueva categoría principal` en `Modal` tras `+ Nueva categoría` y FAB móvil (manteniendo `+ Subcategoría` inline por fila); implementar el cambio en `src/features/categories/CategoriesPanel.tsx` y verificar GREEN.
- [x] 4.3 Actualizar y ampliar `src/features/auth/MembersPanel.test.tsx` en TDD (RED) para encapsular `Añadir conviviente` en `Modal` tras `+ Añadir conviviente` y FAB móvil; implementar el cambio en `src/features/auth/MembersPanel.tsx` y verificar GREEN.

## 5. Integración en `App` y verificación completa

- [x] 5.1 Ajustar el espaciado inferior móvil en `src/app/App.tsx` (`pb-24 sm:pb-8`) y actualizar las pruebas E2E en `src/app/App.test.tsx` para abrir la modal correspondiente en cada flujo de creación; verificar con `npx vitest run src/app/App.test.tsx`.
- [x] 5.2 Ejecutar validación integral en local: `npm run typecheck`, `npm test`, `npm run build` y `openspec validate creation-modals-ui --strict`, verificando 0 errores.

## 6. Entrega por Pull Request y CI

- [x] 6.1 Hacer commit de los cambios en `feature/creation-modals-ui`, subir la rama al remoto y abrir la Pull Request hacia `develop` vinculada con `Closes #<issue>` esperando confirmación verde en GitHub Actions CI.

## Workflow follow-up

- Una vez aprobada y fusionada la PR a `develop`, archivar el cambio `creation-modals-ui` y sincronizar la nueva spec `creation-modals` mediante una rama `chore/archive-creation-modals-ui` y PR a `develop`.
- Actualizar la tabla de progreso en `README.md` durante el archivado.
