# Proposal

## Why

Los gastos e ingresos recurrentes del hogar (alquiler, electricidad, nómina, suscripciones, seguros anuales) y los cobros/pagos puntuales futuros necesitan planificarse con antelación sin convertirse automáticamente en movimientos reales, ya que su importe o fecha exacta suelen variar. Incorporar ahora una zona dedicada de **Pendientes** con confirmación manual y un **GUID determinista (`UUIDv5`)** por ocurrencia completa la gestión operativa diaria del hogar y garantiza que, cuando se implemente la sincronización multi-dispositivo en la nube, dos convivientes que confirmen offline la misma planificación colisionen sobre el mismo identificador en lugar de crear movimientos duplicados.

## What Changes

- **Generador RFC 4122 `UUIDv5` nativo (`Web Crypto SHA-1`)**: función pura y determinista sin dependencias externas para derivar el identificador único de cada ocurrencia pendiente a partir de `(scheduled_rule_id | occurrence_key | account_id)`.
- **Migración SQLite `005_scheduled_transactions`**:
  - Tabla `scheduled_rules` para reglas de gastos o ingresos planificados (`type`, `account_id`, `category_id`, `name`, `expected_amount_cents`, `recurrence`, `custom_interval_value`, `custom_interval_unit`, `start_date`, `end_date`, `date_window_days`, `business_day_rule`, `description`, `is_active`, `is_deleted`, `revision`, `created_at`, `updated_at`).
  - Tabla `scheduled_occurrences` para registrar la resolución de cada ocurrencia (`id` = `UUIDv5` determinista, `scheduled_rule_id`, `occurrence_key`, `status IN ('confirmed', 'skipped')`, `transaction_id`, `acted_by_user_id`, `acted_at`, `revision`, `created_at`, `updated_at`), con unicidad por `(scheduled_rule_id, occurrence_key)`.
- **Motor de calendario y generación de ocurrencias**:
  - Soporte de periodos: `once` (puntual), `weekly` (semanal), `biweekly` (quincenal), `monthly` (mensual con ajuste seguro de fin de mes), `yearly` (anual con ajuste seguro de año bisiesto) y `custom` (personalizado cada `N` días, semanas o meses).
  - Fecha orientativa o rango orientativo (`date_window_days >= 0`, ej. del 1 al 5 de cada mes).
  - Regla opcional de días hábiles excluyendo sábados y domingos (`none | next | previous`).
- **Zona dedicada de **Pendientes** y gestión de planificaciones**:
  - Nueva pestaña **Pendientes** en la navegación principal con contador de pendientes visibles (vencidos y próximos dentro del horizonte configurable, por defecto 30 días).
  - Confirmación manual de cualquier pendiente permitiendo ajustar importe real, fecha real, descripción y adjuntar ticket opcional; crea atómicamente el movimiento en `transactions` usando exactamente el `UUIDv5` determinista de la ocurrencia y marca la ocurrencia como `confirmed`.
  - Opción de **Omitir** una ocurrencia (`status = 'skipped'`) para descartarla sin generar movimiento.
  - Alta, edición y pausado/reactivación/eliminación lógica de reglas planificadas.
  - Aislamiento estricto de privacidad: las reglas y pendientes asociados a una cuenta personal solo son visibles y accionables para el propietario de esa cuenta (ni siquiera se suman en el contador de pendientes de otros convivientes).

### Fuera de alcance (Out of Scope)

- Sincronización remota en Google Drive y resolución visual de conflictos entre dispositivos sobre el mismo `UUIDv5` (corresponden al slice de `encrypted-drive-sync`, que consumirá directamente estos identificadores deterministas y tablas con `revision`).
- Notificaciones push del sistema operativo o recordatorios por correo electrónico.
- Calendarios de festivos nacionales/locales (la regla de días hábiles excluye sábados y domingos).
- Planificación automática de transferencias entre cuentas (en este slice se planifican gastos e ingresos).
- Presupuestos por cuenta y categoría (corresponden al siguiente slice `budgets-tracking`).

## Capabilities

### New Capabilities
- `scheduled-transactions`: Planificación de gastos e ingresos puntuales y recurrentes con rangos de fecha orientativos, ajuste opcional a días hábiles, zona dedicada de Pendientes con confirmación manual o descarte, GUID determinista `UUIDv5` compartido entre ocurrencia y movimiento confirmado, y privacidad heredada de la cuenta.

### Modified Capabilities
<!-- Ninguna capacidad existente cambia sus requisitos normativos en este slice. -->

## Impact

- **Criptografía / utilidades**: nuevo módulo `src/infrastructure/crypto/uuidv5.ts`.
- **Base de datos**: `src/infrastructure/db/migrations.ts` (migración `005_scheduled_transactions`).
- **Dominio y UI**: nuevo módulo `src/features/scheduled/` (motor de calendario/ocurrencias, repositorio, servicio y panel `ScheduledPanel.tsx`), integración en `src/features/transactions/transactionService.ts` (soporte opcional de `explicitId` en la creación atómica de movimiento desde un pendiente confirmado), `src/app/appServices.ts` y `src/app/App.tsx` (nueva pestaña `Pendientes` con badge reactivo).
- **Dependencias**: sin nuevas librerías externas; se utilizan Web Crypto API (`SHA-1` para RFC 4122 `UUIDv5`) y aritmética pura de fechas calendario ISO (`YYYY-MM-DD`) sin problemas de husos horarios.
