# Tasks

## 1. Git Flow inicial

- [x] 1.1 Crear la GitHub Issue para el Slice 7b (`google-drive-oauth`) y verificar que el worktree `.worktrees/slice7` está en la rama `feature/google-drive-oauth` desde `develop` actualizado.

## 2. Cloudflare Pages Functions OAuth sin estado (TDD)

- [x] 2.1 Escribir pruebas unitarias fallidas en `functions/api/auth/google/_oauthHandlers.test.ts` cubriendo intercambio PKCE (`exchange`) exitoso, renovación (`refresh`) exitosa, errores `400` por parámetros faltantes, `500` por variables de entorno faltantes y propagación segura de errores de Google sin exponer `GOOGLE_CLIENT_SECRET`; verificar RED.
- [x] 2.2 Implementar `functions/api/auth/google/_oauthHandlers.ts`, `functions/api/auth/google/exchange.ts` y `functions/api/auth/google/refresh.ts` (y asegurar que `tsconfig.json` / `vitest.config.ts` cubren `functions/`), verificando GREEN y `npm run typecheck`.

## 3. Cliente OAuth PKCE y sesión Drive local (TDD)

- [x] 3.1 Escribir pruebas unitarias fallidas en `src/features/sync/driveAuthClient.test.ts` cubriendo generación PKCE `S256` + `state`, construcción de URL de autorización Google, intercambio en callback con validación estricta de `state` (rechazando `state` inválido), persistencia en `driveSessionStore` y renovación automática de `accessToken` expirado; verificar RED.
- [x] 3.2 Implementar `src/features/sync/driveSessionStore.ts` y `src/features/sync/driveAuthClient.ts`, verificando GREEN.

## 4. `GoogleDriveStorageProvider` sobre Drive API v3 (TDD)

- [x] 4.1 Escribir pruebas unitarias fallidas en `src/infrastructure/storage/googleDriveStorageProvider.test.ts` con `fetch` simulado verificando: `extractDriveFolderId` (URL completa e ID directo), `createHouseholdFolder`, creación/caché de subcarpetas (`changes`, `snapshots`, `receipts`), `put` (multipart create + media patch update), `list` ordenado con paginación `nextPageToken`, `get` binario, `delete`, y reintento único tras `401 Unauthorized` renovando el token; verificar RED.
- [x] 4.2 Implementar `src/infrastructure/storage/googleDriveStorageProvider.ts`, verificando GREEN.

## 5. `CloudSyncController` e integración dinámica en `AppServices` (TDD)

- [x] 5.1 Escribir pruebas de integración fallidas en `src/features/sync/cloudSyncController.test.ts` cubriendo conexión/desconexión sin pérdida local, creación/vinculación de carpeta, `syncNow`, descarga diferida de tickets una vez conectado, `hydrateExistingHousehold` con clave válida e inválida y toggle `autoSyncOnOnline`; verificar RED.
- [x] 5.2 Implementar `src/features/sync/cloudSyncController.ts` y conectarlo en `src/app/appServices.ts` (preservando compatibilidad con `storageProvider` inyectado en tests), verificando GREEN.

## 6. UI de onboarding de 2.º dispositivo, tarjeta `DriveSyncCard` en Hogar y autosincronización (TDD)

- [x] 6.1 Escribir pruebas de UI fallidas en `src/features/sync/DriveSyncCard.test.tsx`, `src/features/sync/JoinHouseholdDriveCard.test.tsx` y ampliar `src/app/App.test.tsx` cubriendo:
  - onboarding de 2.º dispositivo desde Google Drive (carpeta compartida + clave maestra → hidratación → pantalla de acceso por PIN),
  - tarjeta `DriveSyncCard` en la pestaña `Hogar` (conectar, crear/vincular carpeta, `Sincronizar ahora`, toggle autosync y desconectar sin perder datos),
  - disparo de autosincronización al recibir evento `online` cuando Drive está conectado con autosync activo;
  verificar RED.
- [x] 6.2 Implementar `src/features/sync/DriveSyncCard.tsx`, `src/features/sync/JoinHouseholdDriveCard.tsx` e integrarlos en `src/app/App.tsx` (incluyendo manejo de callback OAuth al arrancar y listener `online`), verificando GREEN.

## 7. Documentación de despliegue, validación final y Pull Request

- [x] 7.1 Crear `.env.example` y documentar en `README.md` la configuración de Google Cloud OAuth (modo Testing para hogar privado), variables de Cloudflare Pages (`VITE_GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) y cómo compartir la carpeta del hogar.
- [x] 7.2 Ejecutar en `.worktrees/slice7`: `npm run typecheck`, `npm test`, `npm run build` y `openspec validate google-drive-oauth --strict`, verificando 0 errores.
- [ ] 7.3 Hacer commit en `feature/google-drive-oauth`, subir al remoto y abrir la Pull Request hacia `develop` (`Closes #<issue>`) confirmando GitHub Actions CI en verde.

## Workflow follow-up

- Una vez fusionada la PR a `develop`, archivar `google-drive-oauth`, sincronizar `openspec/specs/google-drive-sync/spec.md`, marcar `7b` como Completado en `README.md` mediante rama `chore/archive-google-drive-oauth` y PR a `develop`, y retirar el worktree `.worktrees/slice7` cuando ya no se necesite.
