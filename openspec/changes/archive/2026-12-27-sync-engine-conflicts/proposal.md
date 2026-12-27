# Proposal

## Why

HuchApp ya cubre todos los dominios funcionales en local (`SQLite WASM`), pero los datos siguen aislados en cada dispositivo. Antes de integrar Google Drive y OAuth (Slice 7b), necesitamos un motor de sincronización cifrado de extremo a extremo, independiente del proveedor de almacenamiento, capaz de consolidar cambios offline de varios dispositivos sin pérdida de datos, transferir tickets bajo demanda y detectar/resolver conflictos (incluidas colisiones deterministas `UUIDv5` en pendientes).

## What Changes

- Se define la abstracción `StorageProvider` (`list`, `get`, `put`, `delete`) junto con una implementación `MemoryStorageProvider` para pruebas multi-dispositivo deterministas.
- Se añade la migración SQLite `007_sync_metadata` con las tablas:
  - `sync_state` (identificador de dispositivo `device_id`, contador de secuencia local, último snapshot y metadatos de sincronización),
  - `sync_entity_watermarks` (última revisión y snapshot sincronizado por entidad para detectar cambios locales sin duplicar lógica en cada repositorio),
  - `sync_applied_deltas` (registro idempotente de archivos delta ya aplicados o publicados),
  - `sync_conflicts` (registro persistente de conflictos abiertos/resueltos con su ámbito de privacidad `visibility` y `owner_user_id`).
- Se implementa el motor de sincronización cifrada (`syncEngine` / `syncService`) cubriendo las 9 entidades de dominio (`household`, `users`, `accounts`, `categories`, `transactions`, `receipts`, `scheduled_rules`, `scheduled_occurrences` y `budgets` con sus relaciones `budget_accounts` y `budget_categories`):
  - Publicación de archivos delta *append-only* cifrados con `AES-256-GCM` v1 (`changes/<ts>_<deviceId>_<seq>.enc`) usando la clave maestra del hogar del `KeyVault` y AAD por archivo.
  - Generación periódica de snapshots completos cifrados (`snapshots/<ts>_<deviceId>.enc`) y manifiesto público mínimo (`manifest.json` sin datos sensibles en claro, solo metadatos KDF/testigo y puntero al último snapshot) para hidratación de nuevos dispositivos.
  - Sincronización diferida (*lazy*) de tickets cifrados (`receipts/<id>.enc`): subida automática de tickets `local_only` -> `synced`, recepción remota como `pending_download`, y descarga + verificación + descifrado bajo demanda al abrir un ticket en `ReceiptService`.
  - Fusión determinista y detección de conflictos: aplicación limpia cuando no hay divergencia local, fusión silenciosa cuando dos dispositivos convergen al mismo estado de negocio, y registro de conflicto en `sync_conflicts` ante ediciones concurrentes divergentes o colisiones del mismo `UUIDv5` en ocurrencias planificadas (por ejemplo, dos confirmaciones con importes distintos o confirmación frente a omisión), sin duplicar jamás registros.
  - Resolución manual de conflictos (`Elegir versión local` / `Elegir versión remota`) con propagación limpia en la siguiente sincronización y aislamiento estricto de conflictos de cuentas personales ajenas.
- Se incorpora la interfaz de revisión y resolución de conflictos lado a lado (`SyncConflictsBanner` / modal o panel accesible desde la barra principal cuando existan conflictos visibles para el usuario activo).

### Fuera de alcance

- Adaptador real de Google Drive API (`GoogleDriveStorageProvider`), autenticación OAuth en Cloudflare Pages Functions (`functions/api/auth/google/*`), selector de carpeta compartida de Drive y onboarding guiado desde Google Drive (corresponden al Slice **7b `google-drive-oauth`**).
- Sincronización automática periódica en segundo plano ligada a credenciales de red de Drive (se conectará en 7b sobre el `syncService` entregado aquí).
- Modificación de las reglas funcionales existentes de cuentas, categorías, movimientos, tickets, planificaciones o presupuestos.

## Capabilities

### New Capabilities
- `sync-engine`: Motor de sincronización offline-first cifrado E2E sobre `StorageProvider` con deltas *append-only*, snapshots periódicos, hidratación de nuevos dispositivos, sincronización diferida de tickets, detección determinista de conflictos (incluyendo colisiones `UUIDv5`) y resolución manual respetando la privacidad de cuentas personales.

### Modified Capabilities
<!-- Ninguna capacidad existente cambia sus requisitos normativos; `receipt-attachments` ya contempla `local_status` ('local_only', 'synced', 'pending_download') y `scheduled-transactions` ya contempla el GUID determinista `UUIDv5`. -->

## Impact

- **Infraestructura**: nueva migración `007_sync_metadata` en `src/infrastructure/db/migrations.ts`; nuevo módulo `src/infrastructure/storage/storageProvider.ts` (`StorageProvider` + `MemoryStorageProvider`).
- **Dominio de sincronización**: nuevo módulo `src/features/sync/` (`syncTypes.ts`, `syncRepository.ts`, `syncCodec.ts`, `syncEngine.ts`, `syncService.ts`, `SyncConflictsModal.tsx` / banner).
- **Integración**: soporte opcional de descarga bajo demanda en `src/features/receipts/receiptService.ts` para tickets en `pending_download`, inyección opcional de `storageProvider` en `src/app/appServices.ts`, e indicador/resolución de conflictos visibles en `src/app/App.tsx`.
- **Pruebas**: suite TDD unitaria y multi-dispositivo (2 instancias SQLite reales + `MemoryStorageProvider` compartido + Web Crypto real) validando convergencia, privacidad, tickets diferidos, snapshots y resolución de conflictos.
