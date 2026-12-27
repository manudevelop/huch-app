# Proposal

## Why

Con el motor de sincronización cifrada E2E ya completado y validado en el Slice 7a (`sync-engine-conflicts`), HuchApp necesita ahora conectar ese motor a **Google Drive** de forma segura desde la PWA (Android y Windows) alojada en **Cloudflare Pages**, de modo que cualquier miembro del hogar pueda sincronizar sus datos cifrados, incorporar un segundo dispositivo y resolver conflictos en un flujo real sin servidor de base de datos propio.

## What Changes

- Se añaden dos **Cloudflare Pages Functions** sin estado (`functions/api/auth/google/exchange.ts` y `functions/api/auth/google/refresh.ts`) para intercambiar el código OAuth 2.0 + PKCE (`S256`) y renovar `access_token` manteniendo `GOOGLE_CLIENT_SECRET` exclusivamente en el servidor, sin almacenar sesiones ni ver jamás la clave maestra ni los datos del hogar.
- Se implementa el cliente OAuth PKCE en el navegador (`driveAuthClient.ts`) y el almacén local de credenciales/carpeta (`driveSessionStore.ts`), incluyendo manejo automático del callback de redirección OAuth y renovación transparente de tokens expirados.
- Se implementa `GoogleDriveStorageProvider` (`src/infrastructure/storage/googleDriveStorageProvider.ts`) sobre la API REST v3 de Google Drive, cumpliendo la interfaz `StorageProvider` del Slice 7a dentro de una carpeta compartida del hogar (`manifest.json`, `changes/`, `snapshots/`, `receipts/`), con creación automática de subcarpetas, soporte para pegar enlace o ID de carpeta compartida y creación de carpeta nueva en 1 clic.
- Se añade un controlador dinámico de sincronización en la nube (`cloudSyncController.ts`) conectado a `AppServices` y `ReceiptService` para conectar/desconectar Drive en tiempo de ejecución, sincronizar manualmente, hidratar un segundo dispositivo, descargar tickets diferidos desde Drive y sincronizar automáticamente al recuperar conectividad (`online`).
- Se amplía el onboarding inicial (`HouseholdSetupForm` / `JoinHouseholdDriveCard`) para permitir elegir entre **Crear un hogar nuevo** o **Unirme a un hogar existente (Google Drive)** introduciendo carpeta compartida y clave maestra, dejando al usuario listo para entrar con su PIN.
- Se añade la tarjeta **Sincronización con Google Drive** (`DriveSyncCard`) en la pestaña **Hogar** para conectar/desconectar Drive, crear o vincular carpeta compartida, pulsar **Sincronizar ahora**, consultar el estado/última sincronización y activar la autosincronización al volver a estar en línea.
- Se documenta en `README.md` la configuración de Google Cloud OAuth y variables de entorno en Cloudflare Pages.

### Fuera de alcance

- Soporte para otros proveedores en la nube distintos de Google Drive (OneDrive, Dropbox, WebDAV) — la abstracción `StorageProvider` deja la puerta abierta para el futuro.
- Integración con Google Picker SDK o sincronización en segundo plano mediante Background Sync API cuando la PWA está completamente cerrada.
- Despliegue automatizado o provisión de cuentas de Google Cloud / Cloudflare del usuario (se documentan los pasos claros en `README.md`).

## Capabilities

### New Capabilities
- `google-drive-sync`: Integración completa de sincronización cifrada sobre Google Drive mediante OAuth 2.0 + PKCE asistido por Cloudflare Pages Functions sin estado, adaptador `GoogleDriveStorageProvider`, incorporación de segundos dispositivos desde carpeta compartida y gestión de sincronización manual/automática en la interfaz.

### Modified Capabilities
<!-- Las capacidades existentes (`sync-engine`, `household-setup`, `receipt-attachments`) no cambian sus requisitos normativos; `google-drive-sync` las conecta a Google Drive. -->

## Impact

- **Cloudflare Pages Functions**: nuevos endpoints `functions/api/auth/google/exchange.ts` y `functions/api/auth/google/refresh.ts` (y utilidades compartidas con tests unitarios).
- **Infraestructura Drive**: `src/infrastructure/storage/googleDriveStorageProvider.ts`, `src/features/sync/driveSessionStore.ts`, `src/features/sync/driveAuthClient.ts`, `src/features/sync/cloudSyncController.ts`.
- **UI y App**: `src/features/sync/DriveSyncCard.tsx`, `src/features/sync/JoinHouseholdDriveCard.tsx`, integración en `src/app/appServices.ts` y `src/app/App.tsx`.
- **Documentación**: guía de despliegue OAuth + Cloudflare Pages en `README.md` y variables ejemplo en `.env.example`.
