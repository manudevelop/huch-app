# Proposal: transactions-and-transfers

## Why

Con el hogar, los convivientes por PIN, las cuentas (compartidas y personales) y el árbol compartido de categorías ya disponibles (Slices 1 y 2), este slice convierte a **HuchApp** en una herramienta diaria plenamente funcional en modo offline: permite registrar gastos, ingresos y transferencias entre cuentas con autoría automática, doble fecha, clasificación por categoría/subcategoría y saldos actualizados en tiempo real.

## What Changes

- Añadir la migración SQLite `003_transactions` con la tabla `transactions`, restricciones `CHECK` para `expense`, `income` y `transfer`, claves foráneas a cuentas, categorías y autor (`created_by_user_id`), baja lógica (`is_deleted`) e índices para consultas rápidas por fecha, cuenta y categoría.
- Implementar el registro, edición y eliminación lógica de **gastos**, **ingresos** y **transferencias entre cuentas**, registrando siempre quién apuntó el movimiento (`created_by_user_id`) y cuándo (`recorded_at`) junto a la fecha real del movimiento (`transaction_date`).
- Garantizar la **privacidad de cuentas personales** en movimientos y transferencias: los movimientos en cuentas personales son invisibles para otros convivientes, y en una transferencia entre una cuenta personal y una compartida los demás miembros ven el movimiento en la cuenta compartida sin revelar jamás el nombre ni el identificador de la cuenta personal ajena.
- Implementar el **cálculo de saldo actual por cuenta** (saldo inicial + ingresos − gastos ± transferencias activas) y mostrarlo tanto en la vista de `Cuentas` como en `Movimientos`.
- Implementar un **listado filtrable de movimientos** (por cuenta, tipo, rango de fechas y categoría/subcategoría con expansión jerárquica padre -> subcategorías) e incorporar la pestaña **Movimientos** como vista principal tras iniciar sesión con PIN.

### Fuera de alcance (Out of Scope)

- Captura, compresión y cifrado de fotos de tickets adjuntas a movimientos (Slice 4: `receipt-attachments`).
- Sincronización cifrada con Google Drive, `StorageProvider`, OAuth en Cloudflare Functions y resolución de conflictos (Slice 5: `encrypted-drive-sync`).
- Movimientos planificados puntuales/recurrentes, zona de Pendientes y GUID determinista (Slice 6: `scheduled-and-pending`).
- Presupuestos multicuentas y multicategorías (Slice 7: `budgets-tracking`).

## Capabilities

### New Capabilities

- `ledger-transactions`: Registro, edición, eliminación lógica, filtrado jerárquico y cálculo de saldos para gastos, ingresos y transferencias entre cuentas con doble fecha, autoría automática y enmascaramiento de cuentas personales ajenas.

### Modified Capabilities

*(Ninguna — las 7 especificaciones vigentes en `openspec/specs/` mantienen intactos sus requisitos).*

## Impact

- **Base de datos local**: Nueva migración versionada `003_transactions` en `src/infrastructure/db/migrations.ts`.
- **Código fuente**: Nuevos módulos en `src/features/transactions/` (`transactionRepository.ts`, `transactionService.ts`, `TransactionsPanel.tsx` + tests), visualización de saldo actual en `src/features/accounts/AccountsPanel.tsx`, registro en `src/app/appServices.ts` y pestaña `Movimientos` en `src/app/App.tsx`.
- **Dependencias**: Sin nuevas dependencias externas.
