# Design

## Context

HuchApp ejecuta `@sqlite.org/sqlite-wasm` (3.55) en un Web Worker (`src/infrastructure/db/sqliteWorker.ts`) usando `opfs-sahpool` para persistencia local sin cabeceras COOP/COEP, guarda la clave maestra derivada en IndexedDB (`KeyVault`), los tickets cifrados en IndexedDB (`ReceiptBlobStore`) y los tokens/estado OAuth de Google Drive en `localStorage`/`sessionStorage` (`driveSessionStore.ts`). El motor de sincronización ya dispone de serialización completa de entidades (`syncRepository.ts`) y cifrado autenticado `AES-256-GCM` (`binaryCrypto.ts` / `syncCodec.ts`).

Véase `proposal.md` para el diagnóstico completo de pérdida de datos y motivación del cambio.

## Goals / Non-Goals

**Goals:**
- Garantizar que un fallo de apertura o bloqueo de OPFS nunca invoque la eliminación del directorio OPFS (`removeVfs()`) ni degrade silenciosamente a `:memory:` ocultando un hogar existente.
- Liberar ordenadamente los `SyncAccessHandle` de OPFS antes de salir hacia Google OAuth y sobrevivir callbacks OAuth entre contextos PWA/navegador.
- Proveer exportación e importación de copias locales `.huchbackup` cifradas E2E con la clave maestra del hogar (entidades + tickets cifrados) con sustitución atómica y validación previa no destructiva.
- Proteger al usuario con un modal preventivo configurable (obligatorio sin persistencia) antes de conectar Drive desde un hogar existente y ofrecer importación local en el onboarding inicial.

**Non-Goals:**
- Migrar a un VFS OPFS basado en `SharedArrayBuffer` / `COOP+COEP` (incompatible con la restricción actual de despliegue y flujo OAuth).
- Añadir nuevas migraciones de esquema SQLite (se reutiliza íntegramente el esquema actual v7).
- Implementar fusión parcial de copias locales con hogares distintos o programación automática de copias.

## Decisions

### D1. Inicialización segura de OPFS con preservación, reintentos y detección de bloqueo

- **Decisión**: En `sqliteWorker.ts`, invocar `sqlite3.installOpfsSAHPoolVfs` con:
  - `name: 'huch-opfs'`
  - `clearOnInit: false`
  - `preserveOnInitFailure: true`
  - `forceReinitIfPreviouslyFailed: true`
- Separar los 3 estados de arranque:
  1. **OPFS disponible y abierto**: `persistent = true`.
  2. **Navegador sin soporte OPFS** (sin `navigator.storage.getDirectory` o sin `FileSystemFileHandle.prototype.createSyncAccessHandle`, o error de API ausente): fallback controlado a `:memory:` (`persistent = false`) manteniendo la compatibilidad con el escenario existente de `local-sqlite-storage`.
  3. **OPFS soportado pero bloqueado** (p. ej. `NoModificationAllowedError` o fallo al adquirir `SyncAccessHandle` mientras otra pestaña/PWA o una transición de página aún lo retiene): reintentar hasta 3 veces con backoff corto (`150ms`, `300ms`, `600ms`). Si persiste el bloqueo, devolver un error tipado (`OPFS_LOCKED`) **sin borrar OPFS ni abrir `:memory:`**. En `App.tsx`, mostrar una pantalla recuperable explicando que HuchApp está abierta en otra pestaña/ventana y ofrecer un botón **Reintentar** que reinicializa el cliente SQLite.
- Al recibir el comando `close` en el worker: cerrar `db` y llamar a `poolUtil.pauseVfs()` si el pool está activo para liberar de inmediato todos los `SyncAccessHandle` antes de `worker.terminate()`. Registrar también un listener `pagehide` en el navegador para disparar el cierre limpio al abandonar la página.
- **Alternativas consideradas**:
  - Usar `opfs-wl` (Web Locks): aún experimental y con comportamiento desigual entre Chromium Android/Windows y navegadores sin COOP/COEP.
  - Caer siempre a `:memory:` con aviso: oculta el hogar real del usuario y hace creer que los datos se perdieron.

### D2. Persistencia compartida del estado pendiente OAuth con TTL corto

- **Decisión**: Cambiar `createBrowserPendingOAuthStore` en `driveSessionStore.ts` de `sessionStorage` a `localStorage` (`huchapp.drive.oauth.pending.v1`). En `driveAuthClient.handleCallback`, validar que `now() - pending.createdAt <= 15 * 60 * 1000` (15 minutos) además de verificar `pending.state === returnedState`, y limpiar siempre el estado pendiente al consumirlo (éxito o error).
- **Motivo**: En PWA instalada en Android o Windows, el callback de Google OAuth frecuentemente aterriza en una pestaña del navegador en vez de la ventana standalone original; `sessionStorage` no se comparte entre pestañas, provocando fallo de `state` y simultáneamente disparando una segunda instancia contra OPFS.
- **Alternativa considerada**: Abrir OAuth en ventana popup (`window.open` + `postMessage`). Bloqueado con frecuencia en móviles/PWAs standalone y más frágil en Cloudflare Pages.

### D3. Formato de copia de seguridad local `.huchbackup` cifrada E2E

- **Decisión**: Definir un sobre JSON UTF-8 descargable con extensión `.huchbackup` (`huchapp-backup-YYYY-MM-DD.huchbackup`):

```
+-------------------------------------------------------------------+
| .huchbackup (JSON UTF-8)                                          |
|  - format: "huchapp-backup"                                       |
|  - version: 1                                                     |
|  - exportedAt: ISO-8601                                           |
|  - householdId: UUID                                              |
|  - kdfSalt, kdfIterations, keyCheckCiphertext, keyCheckIv         |
|  - snapshotCiphertext: Base64(AES-256-GCM(SyncSnapshotDocument))  |
|  - encryptedReceipts: { [receiptId]: Base64(blobCifradoActual) }  |
+-------------------------------------------------------------------+
```

- AAD del snapshot: `backup:v1:${householdId}`.
- Los blobs de `encryptedReceipts` se copian directamente desde `ReceiptBlobStore` (ya están cifrados con `AES-256-GCM` y AAD `receipt:${receiptId}` usando la misma clave maestra del hogar).
- La cabecera no incluye nombre del hogar, moneda, cuentas, usuarios ni importes en claro.
- **Flujo de exportación (`backupService.exportBackup`)**:
  1. Requiere `masterKey` desbloqueada (si no está en `KeyVault`, lanza `MasterKeyLockedError` para que la UI pida la clave maestra y desbloquee).
  2. Lee el hogar, todas las entidades (`listAllSyncEntities`), `appliedDeltas` y los blobs cifrados de todos los recibos activos presentes en `ReceiptBlobStore`.
  3. Cifra el `SyncSnapshotDocument` y devuelve los bytes UTF-8 + nombre de fichero sugerido + conteo de tickets incluidos.
- **Flujo de restauración (`backupService.restoreBackup`)**:
  1. Parsea y valida el esquema del fichero `.huchbackup` (antes de tocar la BD).
  2. Verifica la frase maestra introducida con `verifyMasterKey` contra los campos `kdf*`/`keyCheck*` del fichero.
  3. Deriva `masterKey` y descifra `snapshotCiphertext`, verificando coherencia de `householdId` y formato de `SyncSnapshotDocument`.
  4. Recoge los IDs de tickets locales actuales y el `householdId` previo (si existía) para limpieza posterior.
  5. Ejecuta una única `db.transaction`:
     - Borra las tablas en orden seguro de claves foráneas (`sync_conflicts`, `sync_applied_deltas`, `sync_entity_watermarks`, `sync_state`, `budget_categories`, `budget_accounts`, `budgets`, `scheduled_occurrences`, `scheduled_rules`, `receipts`, `transactions`, `categories`, `accounts`, `users`, `household`).
     - Reaplica todas las entidades con `applySyncEntityRecord` asignando a cada recibo `local_status = 'local_only'` si su blob viene en `encryptedReceipts` (para que pueda subirse si luego se conecta Drive) o `'pending_download'` si no venía embebido.
     - Restaura watermarks y `appliedDeltas`, y crea un `sync_state` fresco.
  6. Escribe los blobs en `ReceiptBlobStore`, elimina los blobs del hogar reemplazado que ya no existan, guarda `masterKey` en `KeyVault` (limpiando la clave del hogar previo si cambió el `householdId`) y desconecta la sesión previa de Google Drive (`cloudSync.disconnect()`).
- **Alternativas consideradas**:
  - Exportar `.sqlite3` binario sin cifrar: rompe el principio de privacidad E2E (expone cuentas personales y finanzas en claro en Descargas) y omite los tickets de IndexedDB.
  - Re-cifrar cada ticket al exportar: innecesario porque ya están cifrados con la misma clave maestra y AAD por ID.

### D4. Modal preventivo al conectar Google Drive y secuencia segura de salida

- **Decisión**:
  - Añadir un store ligero en `localStorage` (`huchapp.drive.connectWarningDismissed.v1`) con versión en memoria para tests.
  - En `DriveSyncCard` (solo visible cuando ya existe hogar), al pulsar **Conectar Google Drive**:
    - Si `!isPersistent` o `!warningDismissed`: abrir un `Modal` accesible (`src/shared/ui/Modal.tsx`):
      - Si `!isPersistent`: alerta crítica indicando que el modo en memoria perderá todos los datos al ir a Google; **no** mostrar la casilla de silenciar.
      - Si `isPersistent`: aviso preventivo recomendando guardar copia de seguridad antes de conectar Drive + casilla `"No volver a mostrar este aviso preventivo"`.
      - Botón inline **Descargar copia de seguridad** (si la clave maestra está bloqueada, muestra un campo inline para desbloquearla y descargar sin abandonar el modal).
      - Botón **Continuar con Google Drive** (si el usuario marcó la casilla en modo persistente, la persiste antes de continuar).
    - Antes de redirigir en `App.tsx`:
      1. Primero construir la URL OAuth (`buildConnectUrl`, que valida configuración y guarda el estado PKCE en `localStorage`). Si esto falla, **no** se cierra SQLite.
      2. Solo cuando la URL está lista, ejecutar `await services.db.close()` y resetear la promesa singleton de servicios si hiciera falta, y acto seguido `window.location.assign(authUrl)`.

### D5. UI de copias locales en `Hogar` y en el arranque sin hogar

- **En arranque sin hogar (`!household`)**: ampliar `onboardingMode` de `'create' | 'join'` a `'create' | 'restore' | 'join'`, añadiendo el botón **Importar copia de seguridad** y el componente `ImportBackupCard` (selector `<input type="file" accept=".huchbackup,application/json">`, campo de clave maestra y botón **Restaurar hogar**). Al completar, recarga el estado base y muestra `PinLoginView`.
- **En pestaña `Hogar`**: añadir `LocalBackupCard` junto a `HouseholdSettingsCard` y `DriveSyncCard` con:
  - Botón **Descargar copia de seguridad** (con desbloqueo inline de clave maestra si está bloqueada).
  - Botón **Restaurar copia de seguridad** que abre un `Modal` de confirmación de reemplazo: advierte explícitamente que se sustituirá el hogar actual, incluye un botón directo **Descargar copia del hogar actual primero**, selector de fichero `.huchbackup`, campo de clave maestra de la copia y confirmación **Reemplazar hogar y restaurar**. Tras restaurar, bloquea la sesión activa (`lockSession`) y recarga el estado base para acceder con PIN al hogar restaurado.

## Risks / Trade-offs

- **Tamaño de `.huchbackup` con muchos tickets en Base64** → Mitigación: los tickets ya se comprimen al adjuntarse (`imageCompressor` en WebP/JPEG reducido). Además, la lectura y escritura del fichero se realiza únicamente bajo acción explícita del usuario.
- **Olvido de la clave maestra al intentar restaurar una copia antigua** → Mitigación: es una consecuencia inherente al cifrado E2E; la UI advierte claramente al descargar la copia de que necesitará la clave maestra para restaurarla.
- **Fallo parcial al borrar blobs antiguos de IndexedDB tras restaurar SQLite** → Mitigación: la escritura de los nuevos blobs ocurre antes de eliminar los antiguos y cualquier error al borrar huérfanos no invalida el hogar restaurado.
- **Singleton `browserServicesPromise` en `appServices.ts` tras error `OPFS_LOCKED` o cierre previo a OAuth** → Mitigación: exponer un helper de reinicio (`resetBrowserAppServices`) o no cachear promesas rechazadas en `createBrowserAppServices()`, permitiendo que el botón **Reintentar** cree limpiamente un nuevo Worker.

## Migration Plan

- Sin migraciones de base de datos (esquema v7 intacto).
- Compatibilidad hacia atrás total con hogares ya creados en OPFS y carpetas existentes de Google Drive.
- Entrega mediante rama `feature/local-backup-and-opfs-resilience` desde `develop` con PR validada por CI (`npm test`, `npm run typecheck`, `npm run build`).
