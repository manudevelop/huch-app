# Tasks: accounts-and-categories

## 1. Git Flow y utilidades monetarias (TDD)

- [x] 1.1 Crear el Issue en GitHub para el Slice 2 (`accounts-and-categories`) y abrir la rama `feature/accounts-and-categories` desde `develop` (verificar con `gh issue view` y `git branch --show-current` igual a `feature/accounts-and-categories`).
- [x] 1.2 **TDD Rojo -> Verde -> Refactor** para utilidades monetarias en céntimos: escribir pruebas unitarias en `src/shared/money/money.test.ts` cubriendo `parseAmountToCents` (enteros, coma/punto decimal, 1–2 decimales, valores negativos y rechazo de formatos inválidos) y `formatCents`; confirmar fallo en rojo, implementar `src/shared/money/money.ts` y verificar que `npm test` pasa en verde.

## 2. Migración SQLite `002_accounts_and_categories` (TDD)

- [x] 2.1 **TDD Rojo -> Verde -> Refactor** para la migración `002_accounts_and_categories`: ampliar `src/infrastructure/db/migrations.test.ts` verificando la creación de las tablas `accounts` y `categories`, los índices, la restricción `CHECK` entre `visibility` y `owner_user_id` y la idempotencia al ejecutar sobre una BD ya migrada a versión 1; confirmar fallo en rojo, añadir la migración en `src/infrastructure/db/migrations.ts` y verificar `npm test`.

## 3. Dominio y repositorios de cuentas y categorías (TDD)

- [x] 3.1 **TDD Rojo -> Verde -> Refactor** para `accountService` y `accountRepository`: escribir pruebas sobre SQLite real en memoria en `src/features/accounts/accountService.test.ts` cubriendo creación de cuentas `shared` y `personal`, aislamiento estricto de visibilidad entre convivientes (listado y bloqueo de lectura/edición/archivado sobre cuentas personales ajenas), validación de nombre, edición incrementando `revision` y archivado/restauración lógica; confirmar fallo en rojo, implementar `accountRepository.ts` y `accountService.ts`, y verificar `npm test`.
- [x] 3.2 **TDD Rojo -> Verde -> Refactor** para `categoryService` y `categoryRepository`: escribir pruebas sobre SQLite real en memoria en `src/features/categories/categoryService.test.ts` cubriendo precarga idempotente del catálogo doméstico inicial (sin regenerar si se archivan todas), alta de categorías padre y subcategorías compartidas, rechazo de 3er nivel, coherencia de `kind` (`expense`/`income`), renombrado, archivado en cascada de padre -> subcategorías, restauración coherente de subcategoría bajo padre archivado y expansión jerárquica `expandCategoryIds` sin duplicados; confirmar fallo en rojo, implementar `defaultCategories.ts`, `categoryRepository.ts` y `categoryService.ts`, y verificar `npm test`.

## 4. Interfaz mobile-first e integración en App (TDD)

- [x] 4.1 **TDD Rojo -> Verde -> Refactor** para `AccountsPanel`: escribir pruebas de componente en `src/features/accounts/AccountsPanel.test.tsx` cubriendo creación de cuenta compartida/personal con saldo inicial, listado agrupado (compartidas y personales), edición, archivado/restauración y visibilidad de archivadas bajo demanda; confirmar fallo en rojo, implementar `src/features/accounts/AccountsPanel.tsx` y verificar `npm test`.
- [x] 4.2 **TDD Rojo -> Verde -> Refactor** para `CategoriesPanel`: escribir pruebas de componente en `src/features/categories/CategoriesPanel.test.tsx` cubriendo visualización del árbol de 2 niveles separado por gastos/ingresos, alta de categoría padre, alta de subcategoría bajo un padre, renombrado y archivado/restauración; confirmar fallo en rojo, implementar `src/features/categories/CategoriesPanel.tsx` y verificar `npm test`.
- [x] 4.3 **TDD Rojo -> Verde -> Refactor** para la integración con navegación por pestañas (`Cuentas`, `Categorías`, `Hogar`) en `appServices.ts` y `App.tsx`: ampliar `src/app/App.test.tsx` verificando el flujo completo sobre SQLite real en memoria donde el usuario A crea una cuenta compartida, una cuenta personal y una subcategoría, cambia de usuario a B con PIN y confirma que B ve la cuenta compartida y la subcategoría nueva pero **no** ve la cuenta personal de A; implementar la integración en `src/app/appServices.ts` y `src/app/App.tsx`, y verificar `npm test`, `npm run typecheck` y `npm run build`.

## 5. Entrega por Pull Request y verificación CI

- [ ] 5.1 Hacer commit y push en `feature/accounts-and-categories`, abrir la Pull Request hacia `develop` enlazando el Issue del Slice 2 (`Closes #<n>`), y verificar mediante `gh pr checks` que el pipeline de CI (`typecheck`, `test`, `build`) finaliza en verde.

## Workflow follow-up

- Revisar y fusionar la PR en `develop` (el cierre del Issue se realizará automáticamente al ser `develop` la rama por defecto).
- Archivar el cambio `accounts-and-categories` con `/openspec-archive-change` sobre una rama `chore/archive-accounts-and-categories` entregada mediante PR hacia `develop`.
