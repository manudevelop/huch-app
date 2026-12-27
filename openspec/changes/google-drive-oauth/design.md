# Design

## Context

El Slice 7a (`sync-engine-conflicts`) dejó lista la abstracción `StorageProvider`, el motor `SyncService` (deltas cifrados `changes/*.enc`, snapshots `snapshots/*.enc`, `manifest.json`, tickets diferidos `receipts/*.enc`, hidratación `hydrateFromRemote` y conflictos `SyncConflictsModal`). Véase `proposal.md` para la motivación de este Slice 7b.

Restricciones relevantes:
- PWA desplegada en **Cloudflare Pages** (con soporte nativo de **Pages Functions** en `functions/`).
- Sin dependencias nuevas pesadas (solo Fetch API + Web Crypto API nativa ya presente en navegadores modernos y Workers de Cloudflare).
- Privacidad: las Cloudflare Pages Functions son 100% *stateless*, jamás ven la clave maestra ni datos del hogar; la conexión de Google Drive es por dispositivo/conviviente y se guarda localmente (nunca dentro de SQLite sincronizado).

## Goals / Non-Goals

**Goals:**
- Implementar `functions/api/auth/google/exchange.ts` y `functions/api/auth/google/refresh.ts` con lógica pura extraída y testeada unitariamente en Vitest.
- Implementar `GoogleDriveStorageProvider` sobre Google Drive REST API v3 compatible al 100% con el `StorageProvider` del Slice 7a (incluyendo `supportsAllDrives=true&includeItemsFromAllDrives=true` para carpetas compartidas entre miembros del hogar).
- Soportar conexión/desconexión dinámica de Drive en tiempo de ejecución mediante `CloudSyncController`, de forma que `ReceiptService` también pueda descargar tickets diferidos desde Drive apenas el usuario conecte su carpeta, sin recargar la app.
- Proveer una UX clara en onboarding (unir 2.º dispositivo) y en la pestaña `Hogar` (`DriveSyncCard`), manteniendo la app 100% funcional offline incluso si `VITE_GOOGLE_CLIENT_ID` no está configurado aún en el entorno.

**Non-Goals:**
- No se usa Google Identity Services (`gsi`) ni Google Picker JS externos para evitar cargar scripts de terceros incompatibles con offline-first estricto y CSP; se usa OAuth 2.0 Authorization Code + PKCE (`S256`) estándar con redirección limpia.
- No se añade base de datos ni KV en Cloudflare: los tokens viven solo en el dispositivo del usuario.

## Decisions

### 1. Cloudflare Pages Functions sin estado (`functions/api/auth/google/`)
- **Decisión**: Extraer las funciones puras `handleGoogleTokenExchange(request, env, fetchImpl)` y `handleGoogleTokenRefresh(request, env, fetchImpl)` en `functions/api/auth/google/_oauthHandlers.ts` y exponer `onRequestPost` en `exchange.ts` y `refresh.ts`.
- **Por qué**: Permite testear todos los casos (200, 400 parámetros faltantes, 500 env faltante, errores de Google 400/401) directamente con Vitest sin depender de `wrangler` en CI, y garantiza tipado estricto con `tsc --noEmit` usando tipos locales mínimos de Cloudflare Pages (`PagesFunctionContext`).
- **Nota sobre `tsconfig.json`**: Incluir `functions` o validar sus tipos sin romper el build de Vite (`vite build` solo compila `src/`). Verificaremos `tsconfig.json` para asegurar que `npm run typecheck` valide tanto `src/` como `functions/`!

### 2. Scope OAuth `https://www.googleapis.com/auth/drive` para carpeta compartida del hogar
- **Decisión**: Usar scope `https://www.googleapis.com/auth/drive` con `access_type=offline&prompt=consent` para obtener `refresh_token`.
- **Por qué**: Con `drive.file`, el segundo conviviente (Luis) no puede leer ni escribir mediante REST en una carpeta compartida creada por Ana sin integrar el SDK online de Google Picker. Como HuchApp es para uso privado por hogar (app OAuth en modo *Testing* en Google Cloud Console con los correos de los miembros del hogar), el scope `drive` permite pegar directamente el enlace o ID de la carpeta compartida sin dependencias de terceros. Se documenta explícitamente en `README.md`.

### 3. Mapeo de rutas en `GoogleDriveStorageProvider`
- **Decisión**:
  - Raíz configurada = `folderId` compartido del hogar.
  - Rutas sin `/` (ej. `manifest.json`) viven directamente bajo `folderId`.
  - Rutas con un nivel `<dir>/<filename>` (`changes/...`, `snapshots/...`, `receipts/...`) viven en la subcarpeta `<dir>` bajo `folderId`, creada bajo demanda al escribir (`mimeType: application/vnd.google-apps.folder`) y cacheada en memoria por instancia.
  - `list(prefix)`:
    - Si `prefix` es `changes/`, `snapshots/` o `receipts/`, busca esa subcarpeta y lista todos los archivos paginando (`nextPageToken`) devolviendo `${dir}/${file.name}` ordenados lexicográficamente.
    - Si `prefix === ''`, lista archivos raíz + archivos de subcarpetas conocidas (`changes`, `snapshots`, `receipts`).
  - `put(path, data, contentType)`:
    - Busca si ya existe un archivo con ese nombre en la carpeta padre: si existe hace `PATCH /upload/drive/v3/files/{id}?uploadType=media`; si no existe hace `POST /upload/drive/v3/files?uploadType=multipart` (metadata JSON + contenido binario).
  - Manejo de `401`: wrapper `authorizedFetch` que pide el token actual, y ante `response.status === 401` solicita `refreshToken(force = true)` una sola vez y reintenta la petición.

### 4. `CloudSyncController` como fachada dinámica en `AppServices`
- **Decisión**: Crear `src/features/sync/cloudSyncController.ts` que encapsula:
  - `DriveSessionStore` (respaldado por `localStorage` en navegador y memoria en tests),
  - `DriveAuthClient` (PKCE `S256`, construcción de URL de autorización, callback `?code=&state=`, refresh automático con margen de 60s),
  - instancia perezosa de `GoogleDriveStorageProvider` + `SyncService` cuando `session.folderId && session.accessToken` están presentes (o `storageProvider` inyectado explícitamente en tests del Slice 7a, preservando 100% de compatibilidad hacia atrás!).
- **Por qué**: Permite conectar Drive después de haber creado el hogar, cambiar de carpeta, desconectar limpiamente y proveer `downloadReceiptBlob` dinámico a `ReceiptService` sin reiniciar `AppServices`.

### 5. Integración en `App.tsx` (Onboarding + Pestaña Hogar + Auto-sync `online`)
- **Callback OAuth al arrancar**: en el `useEffect` de arranque de `App.tsx`, si `window.location.search` trae `code` y `state` (o `error`), delega en `cloudSyncController.handleOAuthCallback(...)`, limpia la URL con `window.history.replaceState` y guarda el resultado/aviso para mostrarlo tanto si estamos en el onboarding de 2.º dispositivo como si ya estamos dentro del hogar.
- **Onboarding (sin hogar local)**: en `HouseholdSetupForm` (o un contenedor en `App.tsx`), dos pestañas/botones claros: **Crear hogar nuevo** | **Unirme desde Google Drive** (`JoinHouseholdDriveCard`).
- **Pestaña `Hogar`**: se añade `DriveSyncCard` junto a `HouseholdSettingsCard` y `MembersPanel`.
- **Autosincronización al volver online**: `useEffect` escuchando el evento `online` de `window`: cuando existe `household`, `activeUser`, `driveState.status === 'connected'`, `driveState.autoSyncOnOnline === true` y `masterKeyUnlocked === true`, ejecuta `syncNow()` y refresca datos/conflictos silenciosamente.

## Risks / Trade-offs

- **[Tokens OAuth en `localStorage` en PWA cliente]** → En una SPA pura sin backend de sesiones es el mecanismo estándar para persistencia offline entre reinicios; el impacto queda acotado porque el acceso a la carpeta Drive solo contiene archivos cifrados E2E (inútiles sin la clave maestra del hogar) y el usuario puede revocar el acceso en cualquier momento desde Google o desconectar en `Hogar`.
- **[Subida duplicada de subcarpetas `changes/` si dos dispositivos crean la primera vez a la vez]** → En `ensureSubfolder`, buscar por nombre ordenando por `createdTime asc` y seleccionar siempre la más antigua minimiza divergencias; además el primer dispositivo que crea la carpeta y hace el sync inicial ya crea `changes/`, `snapshots/` y `manifest.json` antes de compartir el ID con el resto.
- **[Entorno local/dev sin `VITE_GOOGLE_CLIENT_ID` configurado]** → La UI muestra un aviso claro explicando qué variables configurar (`VITE_GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) sin romper ninguna funcionalidad offline.
