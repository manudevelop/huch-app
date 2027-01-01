# Proposal

## Why

Al intentar conectar una instancia de HuchApp con datos previos a Google Drive, un error en la redirección o concurrencia de pestañas provoca la pérdida irreversible de los datos locales. En el código actual concurren tres fallos: `installOpfsSAHPoolVfs` se ejecuta sin `preserveOnInitFailure: true` (por lo que `@sqlite.org/sqlite-wasm` ejecuta `removeVfs()` y borra recursivamente el directorio OPFS ante cualquier bloqueo temporal de acceso), la app redirige a Google OAuth sin cerrar antes SQLite y guardando el `state` PKCE en `sessionStorage` (fallando entre pestañas/PWA), y el usuario no dispone de copias de seguridad locales ni aviso previo antes de conectar Drive.

## What Changes

- Blindar la inicialización de SQLite sobre OPFS (`preserveOnInitFailure: true`, `forceReinitIfPreviouslyFailed: true`, reintentos breves ante bloqueos transitorios y cierre ordenado antes de salir de la página), impidiendo que un bloqueo por otra pestaña borre los datos o caiga silenciosamente a una base `:memory:` vacía.
- Mover el estado pendiente de Google OAuth PKCE de `sessionStorage` a `localStorage` con caducidad corta (15 minutos) para sobrevivir transiciones entre PWA y navegador en Android y Windows.
- Introducir un formato único de copia de seguridad local cifrado de extremo a extremo con la clave maestra del hogar (`.huchbackup`, `AES-256-GCM`) que empaqueta todas las entidades del hogar y los blobs cifrados de los tickets locales sin exponer datos financieros en claro.
- Añadir en la pestaña `Hogar` una tarjeta de copias de seguridad locales para descargar copias en cualquier momento y restaurar desde un fichero `.huchbackup` (validando clave maestra y formato antes de tocar la BD actual, exigiendo confirmación de sobrescritura con opción de respaldar antes y desconectando cualquier sesión Drive previa para no mezclar hogares).
- Añadir un modal preventivo al pulsar `Conectar Google Drive` desde un hogar ya construido con acceso directo a descargar copia de seguridad y una casilla `"No volver a mostrar este aviso preventivo"` (no silenciable si la app opera en modo sin persistencia `:memory:`).
- Añadir la opción **Importar copia de seguridad** en la pantalla inicial sin hogar junto a **Nuevo hogar** y **Unirme desde Google Drive**.

### Fuera de alcance (Out of Scope)

- Sustituir automáticamente el hogar local al vincular una carpeta de Google Drive perteneciente a otro hogar distinto (se mantiene el rechazo explícito actual para evitar sobrescrituras cruzadas).
- Copias de seguridad automáticas programadas en segundo plano hacia disco o proveedores en la nube distintos de Google Drive.
- Fusión parcial de una copia de seguridad con un hogar existente (restaurar siempre reemplaza el hogar local de forma atómica).

## Capabilities

### New Capabilities

- `local-backup-restore`: Exportación y restauración local de copias de seguridad cifradas E2E (`.huchbackup`) que incluyen el estado completo de SQLite del hogar y los blobs cifrados de tickets locales, utilizables tanto desde `Hogar` en cualquier momento como durante el arranque inicial sin hogar.

### Modified Capabilities

- `local-sqlite-storage`: Garantizar la preservación de OPFS ante errores de inicialización, reintentos breves ante bloqueos transitorios, detección explícita de bloqueo por otra pestaña sin degradar en silencio a `:memory:`, y liberación limpia de handles al abandonar la página.
- `google-drive-sync`: Persistir el estado pendiente OAuth PKCE en `localStorage` con caducidad corta, liberar SQLite antes de redirigir a Google y mostrar un aviso preventivo configurable (con descarga de copia de seguridad, obligatorio si no hay persistencia en disco) antes de conectar Drive desde un hogar existente.
- `household-setup`: Ampliar el onboarding sin hogar para ofrecer la importación de una copia de seguridad local además de crear un hogar nuevo o unirse desde Google Drive.

## Impact

- Persistencia local: `src/infrastructure/db/sqliteWorker.ts`, `src/infrastructure/db/sqliteClient.ts`, `src/infrastructure/db/types.ts`.
- OAuth y sincronización Drive: `src/features/sync/driveSessionStore.ts`, `src/features/sync/driveAuthClient.ts`, `src/features/sync/DriveSyncCard.tsx`.
- Nueva feature de respaldo local: `src/features/backup/` (codec, servicio de exportación/restauración, tarjeta en `Hogar` y tarjeta de importación inicial).
- Orquestación y UI principal: `src/app/appServices.ts`, `src/app/App.tsx`.
- Cobertura TDD: nuevos tests unitarios y de integración en Vitest/Testing Library para OPFS lock/recovery, OAuth `localStorage` TTL, codec/servicio de backup, modal preventivo en Drive, restauración y onboarding.
