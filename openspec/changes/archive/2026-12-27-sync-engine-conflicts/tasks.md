# Tasks

## 1. Git Flow inicial

- [x] 1.1 Crear la GitHub Issue para el Slice 7a (`sync-engine-conflicts`) y verificar que el worktree `.worktrees/slice7` está en la rama `feature/sync-engine-conflicts` desde `develop` actualizado.

## 2. `StorageProvider` y migración SQLite `007_sync_metadata` (TDD)

- [x] 2.1 Escribir pruebas unitarias fallidas en `src/infrastructure/storage/storageProvider.test.ts` (listado ordenado por prefijo, `put`/`get`/`delete`, aislamiento de buffers) y ampliar `src/infrastructure/db/migrations.test.ts` para las tablas `sync_state`, `sync_entity_watermarks`, `sync_applied_deltas` y `sync_conflicts` con sus restricciones `CHECK`; verificar RED con `npx vitest run`.
- [x] 2.2 Implementar `src/infrastructure/storage/storageProvider.ts` (`StorageProvider` + `MemoryStorageProvider`) y la migración `007_sync_metadata` en `src/infrastructure/db/migrations.ts`, verificando GREEN en ambas suites.

## 3. Codec cifrado E2E y repositorio de metadatos de sincronización (TDD)

- [x] 3.1 Escribir pruebas unitarias fallidas en `src/features/sync/syncCodec.test.ts` verificando cifrado/descifrado `AES-256-GCM` v1 con AAD por ruta (`delta:<path>`, `snapshot:<path>`), rechazo ante manipulación/clave incorrecta y serialización del `manifest.json` sin datos financieros en claro; implementar `src/features/sync/syncTypes.ts` y `src/features/sync/syncCodec.ts` hasta poner en GREEN.
- [x] 3.2 Escribir pruebas unitarias fallidas en `src/features/sync/syncRepository.test.ts` verificando lectura/escritura de `sync_state` (`device_id` único), `sync_entity_watermarks`, `sync_applied_deltas`, extracción ordenada topológicamente de las 9 entidades (incluyendo agregado `budget` + cuentas/categorías y categorías padre->hija) y consultas de `sync_conflicts` con filtrado estricto de privacidad; implementar `src/features/sync/syncRepository.ts` hasta poner en GREEN.

## 4. Motor de sincronización, snapshots e hidratación multi-dispositivo (TDD)

- [x] 4.1 Escribir pruebas de integración multi-dispositivo fallidas (2 SQLite reales + `MemoryStorageProvider` compartido + Web Crypto real) en `src/features/sync/syncService.test.ts` cubriendo:
  - convergencia offline limpia de las 9 entidades sin duplicados e idempotencia al re-sincronizar,
  - cifrado E2E real en `changes/`, `snapshots/` y ausencia de datos en claro en `manifest.json`,
  - generación periódica de snapshots e hidratación de un segundo dispositivo con clave maestra válida y rechazo con clave inválida,
  - fallo controlado con `MasterKeyLockedError` si la clave maestra está bloqueada;
  verificar estado RED.
- [x] 4.2 Implementar `src/features/sync/syncEngine.ts` y `src/features/sync/syncService.ts` cubriendo pull/push de deltas, snapshots periódicos e hidratación de nuevo dispositivo, poniendo las pruebas anteriores en GREEN.

## 5. Sincronización diferida (lazy) de tickets cifrados (TDD)

- [x] 5.1 Ampliar `src/features/sync/syncService.test.ts` y `src/features/receipts/receiptService.test.ts` (RED) verificando: subida automática de tickets `local_only` -> `synced`, recepción remota como `pending_download` sin descarga previa del blob, descarga + verificación SHA-256/AAD + descifrado bajo demanda al llamar a `getReceiptImage` cambiando a `synced`, y borrado del blob local cuando llega un delta con `is_deleted = 1`.
- [x] 5.2 Integrar `downloadReceiptBlob` opcional en `src/features/receipts/receiptService.ts` y la subida/limpieza de blobs en `src/features/sync/syncEngine.ts`, verificando GREEN en ambas suites.

## 6. Detección y resolución de conflictos (incluyendo `UUIDv5` y privacidad) (TDD)

- [x] 6.1 Ampliar `src/features/sync/syncService.test.ts` (RED) cubriendo:
  - colisión offline del mismo pendiente `UUIDv5` confirmado con importes distintos (sin duplicar en `transactions`, conflicto abierto con versión local y remota),
  - colisión offline `confirmed` vs `skipped` sobre el mismo pendiente `UUIDv5` (sin alterar saldos prematuramente y limpiando/creando la transacción al resolver),
  - fusión silenciosa cuando dos dispositivos convergen al mismo estado canónico,
  - edición concurrente divergente en movimientos/cuentas/presupuestos y resolución eligiendo `local` o `remote` con convergencia definitiva al volver a sincronizar,
  - aislamiento total de conflictos de cuentas personales ajenas (`listVisibleConflicts` y rechazo en `resolveConflict`).
- [x] 6.2 Completar la lógica de detección, emparejamiento `UUIDv5` y resolución `local`/`remote` en `src/features/sync/syncEngine.ts` y `src/features/sync/syncService.ts`, verificando GREEN.

## 7. Interfaz de resolución de conflictos e integración en `App` (TDD)

- [x] 7.1 Escribir pruebas de UI fallidas en `src/features/sync/SyncConflictsModal.test.tsx` (comparación lado a lado versión local vs remota, botones `Elegir versión local` y `Elegir versión remota`, estado vacío/cierre) y ampliar `src/app/App.test.tsx` verificando que el aviso/contador de conflictos solo aparece al usuario con acceso (nunca para conflictos personales ajenos) y permite resolverlos actualizando la vista.
- [x] 7.2 Implementar `src/features/sync/SyncConflictsModal.tsx`, conectar `syncService` y `storageProvider` opcional en `src/app/appServices.ts` e integrar el indicador y modal de conflictos en `src/app/App.tsx`, verificando GREEN.

## 8. Validación final y Pull Request

- [x] 8.1 Ejecutar en `.worktrees/slice7`: `npm run typecheck`, `npm test`, `npm run build` y `openspec validate sync-engine-conflicts --strict`, verificando 0 errores.
- [x] 8.2 Hacer commit en `feature/sync-engine-conflicts`, subir al remoto y abrir la Pull Request hacia `develop` (`Closes #<issue>`) confirmando GitHub Actions CI en verde.

## Workflow follow-up

- Una vez fusionada la PR a `develop`, archivar `sync-engine-conflicts`, sincronizar `openspec/specs/sync-engine/spec.md` y actualizar `README.md` mediante rama `chore/archive-sync-engine-conflicts` y PR a `develop`.
- A continuación iniciar el Slice **7b (`google-drive-oauth`)** sobre el `StorageProvider` y `syncService` ya consolidados.
