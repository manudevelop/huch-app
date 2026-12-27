# Proposal: accounts-and-categories

## Why

Con el hogar y los convivientes identificados por PIN ya operativos sobre SQLite local (Slice 1), el siguiente paso imprescindible para registrar la economía doméstica es modelar **dónde vive el dinero** (cuentas compartidas y cuentas personales invisibles para el resto) y **cómo se clasifican los movimientos** (árbol compartido de categorías de 2 niveles). Establecer ambos catálogos con integridad relacional y aislamiento por usuario desbloquea directamente el registro de movimientos y presupuestos en los siguientes slices.

## What Changes

- Añadir la migración SQLite `002_accounts_and_categories` con tablas `accounts` y `categories`, restricciones de integridad (`shared` vs `personal` con propietario obligatorio, importes en céntimos enteros, jerarquía padre/hija) y metadatos de trazabilidad (`id` UUID, `revision`, `created_at`, `updated_at`).
- Implementar la gestión de **cuentas del hogar** (`shared` y `personal`): creación (cuenta corriente, ahorro, efectivo o tarjeta, con saldo inicial), edición y archivado lógico, garantizando que las cuentas personales de un usuario sean completamente invisibles e inaccesibles para los demás convivientes en consultas y UI.
- Implementar la gestión del **árbol compartido de categorías de 2 niveles**: categorías padre (`expense` / `income`) y subcategorías hijas, catálogo doméstico inicial editable (incluyendo *Casa* -> *Alquiler/Hipoteca*, *Electricidad*, *Agua*, *Telecomunicaciones*, etc.), regla estricta de máximo 2 niveles, archivado lógico y utilidad de expansión padre -> subcategorías sin duplicados.
- Incorporar una navegación *mobile-first* por pestañas dentro de la sesión desbloqueada (`Cuentas`, `Categorías`, `Hogar`) para operar de forma clara en Android y Windows.

### Fuera de alcance (Out of Scope)

- Registro de gastos, ingresos, transferencias y cálculo dinámico de saldos por movimientos (Slice 3: `transactions-and-transfers`).
- Captura, compresión y cifrado de fotos de tickets (Slice 4: `receipt-attachments`).
- Sincronización cifrada con Google Drive, `StorageProvider`, OAuth en Cloudflare Functions y resolución de conflictos (Slice 5: `encrypted-drive-sync`).
- Movimientos planificados, zona de Pendientes y GUID determinista (Slice 6: `scheduled-and-pending`).
- Presupuestos multicuentas y multicategorías (Slice 7: `budgets-tracking`).

## Capabilities

### New Capabilities

- `household-accounts`: Gestión de cuentas financieras compartidas y personales del hogar con saldo inicial en céntimos, archivado lógico y aislamiento estricto de visibilidad para cuentas personales ajenas.
- `category-tree`: Gestión del árbol compartido de categorías de 2 niveles (padre y subcategorías) para gastos e ingresos, con catálogo doméstico inicial editable y expansión jerárquica padre -> subcategorías.

### Modified Capabilities

*(Ninguna — las 5 especificaciones existentes en `openspec/specs/` mantienen sus requisitos intactos).*

## Impact

- **Base de datos local**: Nueva migración versionada `002_accounts_and_categories` en `src/infrastructure/db/migrations.ts`.
- **Código fuente**: Nuevos módulos de dominio, repositorio y UI en `src/features/accounts/` y `src/features/categories/`, utilidades de formato monetario en `src/shared/money/`, registro de servicios en `src/app/appServices.ts` y navegación por secciones en `src/app/App.tsx`.
- **Dependencias**: Sin nuevas dependencias externas.
