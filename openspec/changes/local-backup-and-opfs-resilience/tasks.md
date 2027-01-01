# Tasks

## 1. Preparación Git Flow

- [x] 1.1 Crear una GitHub Issue describiendo la pérdida de datos en OPFS/OAuth y los requisitos de copias locales/restauración, y verificar su número y enlace en el repositorio.
- [x] 1.2 Crear la rama `feature/local-backup-and-opfs-resilience` desde `develop` actualizada y confirmar con `git status` y `git branch` que el árbol está limpio sobre la nueva rama.

## 2. Blindaje de persistencia OPFS y ciclo de vida SQLite

- [x] 2.1 (TDD) Extraer y probar la lógica de inicialización OPFS (`opfsInit.ts` / `sqliteWorker.ts`): escribir tests unitarios que fallen verificando `preserveOnInitFailure: true`, `forceReinitIfPreviouslyFailed: true`, reintentos breves ante bloqueos transitorios, detección de error tipado `OPFS_LOCKED` sin borrar datos ni degradar a `:memory:` cuando OPFS existe pero está bloqueado, y fallback a `:memory:` únicamente cuando faltan APIs OPFS; implementar hasta pasar `npm test`.
- [x] 2.2 (TDD) Añadir tests en `sqliteClient.test.ts` verificando la propagación del error `OPFS_LOCKED`, la liberación ordenada (`close` + `pauseVfs` en el worker) y el reinicio limpio de `createBrowserAppServices` tras un fallo de inicialización; implementar y verificar con `npm test`.
- [x] 2.3 (TDD) Añadir en `App.test.tsx` un test que verifique que ante `OPFS_LOCKED` se muestra un aviso claro de "otra pestaña abierta" con botón **Reintentar** (que vuelve a intentar inicializar sin ocultar ni borrar datos) y que al cerrar/salir (`pagehide`) se libera SQLite; implementar en `App.tsx` y `appServices.ts` hasta pasar `npm test`.

## 3. Resiliencia del flujo OAuth PKCE y cierre limpio antes de redirigir

- [x] 3.1 (TDD) Escribir tests en `driveAuthClient.test.ts` para el almacenamiento compartido (`localStorage`) del estado pendiente OAuth (`state` y `codeVerifier`), rechazo de estado caducado tras 15 minutos y limpieza tras el primer uso; actualizar `driveSessionStore.ts` y `driveAuthClient.ts` hasta pasar `npm test`.
- [x] 3.2 (TDD) Escribir tests en `App.test.tsx` verificando que al iniciar la conexión con Google Drive se construye primero la URL OAuth (sin cerrar SQLite si falla la configuración) y, justo antes de redirigir, se invoca `db.close()` para liberar los locks OPFS; implementar en `App.tsx` y verificar con `npm test`.

## 4. Servicio y codec de copias de seguridad locales cifradas (`.huchbackup`)

- [x] 4.1 (TDD) Escribir tests en `src/features/backup/backupCodec.test.ts` verificando la codificación/descodificación `.huchbackup` (`AES-256-GCM` con AAD `backup:v1:<householdId>`), ausencia de nombre del hogar o datos financieros en claro en la cabecera, empaquetado de blobs cifrados de tickets y rechazo ante JSON inválido o payload manipulado; implementar `backupCodec.ts` hasta pasar `npm test`.
- [x] 4.2 (TDD) Escribir tests en `src/features/backup/backupService.test.ts` cubriendo: exportación con clave desbloqueada (entidades + tickets cifrados), lanzamiento de `MasterKeyLockedError` si la clave está bloqueada, validación de clave maestra previa sin alterar la BD ante clave incorrecta o fichero corrupto, restauración atómica sobre BD vacía y sobre un hogar existente (reemplazando tablas SQLite, restaurando blobs de tickets con `local_status` correcto, limpiando blobs y clave del hogar anterior y desconectando Drive); implementar `backupService.ts`, conectarlo en `appServices.ts` y verificar con `npm test`.

## 5. Aviso preventivo en Google Drive y UI de respaldo/restauración

- [x] 5.1 (TDD) Escribir tests en `DriveSyncCard.test.tsx` para el modal preventivo al pulsar `Conectar Google Drive`: visualización en modo persistente con descarga directa de copia `.huchbackup` y casilla `No volver a mostrar este aviso preventivo` (persistida y respetada en intentos posteriores), y aviso obligatorio no silenciable en modo sin persistencia (`isPersistent=false`) incluso si antes se marcó la casilla; implementar el store de preferencia y actualizar `DriveSyncCard.tsx` hasta pasar `npm test`.
- [x] 5.2 (TDD) Escribir tests en `src/features/backup/LocalBackupCard.test.tsx` para la tarjeta en `Hogar`: descarga directa de copia de seguridad (incluyendo desbloqueo inline de clave maestra si está bloqueada) y modal de restauración desde fichero `.huchbackup` con confirmación explícita de reemplazo, opción de descargar copia previa del hogar actual y manejo de errores; implementar `LocalBackupCard.tsx` y verificar con `npm test`.
- [x] 5.3 (TDD) Escribir tests en `src/features/backup/ImportBackupCard.test.tsx` y `App.test.tsx` para: (a) pantalla inicial sin hogar con las 3 opciones (`Nuevo hogar`, `Importar copia de seguridad`, `Unirme desde Google Drive`) y restauración completa pasando a `PinLoginView`, y (b) flujo integrado desde `Hogar` (exportar, restaurar sobre hogar activo desconectando Drive y cerrando sesión al PIN del hogar restaurado, y aviso previo al conectar Drive); implementar `ImportBackupCard.tsx` e integrar en `App.tsx` hasta pasar `npm test`.

## 6. Verificación integral y entrega Git Flow

- [x] 6.1 Ejecutar la suite completa (`npm test`), comprobación de tipos (`npm run typecheck`) y compilación de producción (`npm run build`), verificando cero errores ni advertencias de tipos.
- [ ] 6.2 Confirmar cambios en commits claros en `feature/local-backup-and-opfs-resilience`, abrir Pull Request hacia `develop` enlazando la GitHub Issue (`Closes #<n>`) y verificar que los checks de GitHub Actions CI pasan en verde.

## Workflow follow-up

- Archivar el cambio en OpenSpec (`openspec archive`) en una rama `chore/archive-local-backup-and-opfs-resilience` tras el merge del PR a `develop`.
- Verificar que las especificaciones principales en `openspec/specs/` reflejan correctamente los cambios archivados.
